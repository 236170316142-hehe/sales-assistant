"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import { Device } from '@twilio/voice-sdk';

type Props = {
  apiBaseUrl: string;
  conferenceName: string | null;
  autoJoin?: boolean;
};

type BridgeStatus = 'idle' | 'loading-token' | 'ready' | 'connecting' | 'connected' | 'error';

type BrowserSpeechRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

type SpeechRecognitionEvent = {
  results: Array<Array<{ transcript?: string }> & { isFinal?: boolean }>;
};

export default function TwilioVoiceBridge({ apiBaseUrl, conferenceName, autoJoin = true }: Props) {
  const [status, setStatus] = useState<BridgeStatus>('idle');
  const [message, setMessage] = useState('Start an outbound call to open the browser voice bridge.');
  const [speechOnlyMode, setSpeechOnlyMode] = useState(false);
  const deviceRef = useRef<Device | null>(null);
  const callRef = useRef<Awaited<ReturnType<Device['connect']>> | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const autoJoinAttemptedRef = useRef<string | null>(null);
  const identity = useMemo(() => {
    if (typeof window === 'undefined') {
      return `rep-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }

    const storageKey = 'sales-assistant-twilio-identity';
    const storedIdentity = window.sessionStorage.getItem(storageKey);
    if (storedIdentity) {
      return storedIdentity;
    }

    const nextIdentity = `rep-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem(storageKey, nextIdentity);
    return nextIdentity;
  }, []);

  useEffect(() => {
    autoJoinAttemptedRef.current = null;
    callRef.current = null;

    if (!conferenceName) {
      setStatus('idle');
      setMessage('Start an outbound call to open the browser voice bridge.');
      setSpeechOnlyMode(false);
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      deviceRef.current?.destroy();
      deviceRef.current = null;
      return;
    }

    const controller = new AbortController();
    let disposed = false;

    setStatus('loading-token');
    setSpeechOnlyMode(false);
    setMessage(`Preparing browser audio for ${conferenceName}.`);

    const loadDevice = async () => {
      try {
        const response = await fetch(`${apiBaseUrl}/api/twilio/token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identity }),
          signal: controller.signal
        });

        const payload = (await response.json()) as { token?: string; error?: string; detail?: string };

        if (!response.ok || !payload.token) {
          throw new Error(payload.detail ?? payload.error ?? 'Unable to mint a Twilio token');
        }

        const device = new Device(payload.token, {
          appName: 'sales-assistant-portal',
          closeProtection: 'A live sales call is in progress.',
          enableImprovedSignalingErrorPrecision: true
        });

        deviceRef.current?.destroy();
        deviceRef.current = device;

        device.on('registered', () => {
          if (disposed) return;

          setStatus('ready');
          setMessage('Browser voice ready. Join the live call from the portal.');

          if (autoJoin && autoJoinAttemptedRef.current !== conferenceName) {
            autoJoinAttemptedRef.current = conferenceName;
            void joinConference();
          }
        });

        device.on('unregistered', () => {
          if (disposed) return;

          setStatus('idle');
          setMessage('Voice bridge disconnected.');
          recognitionRef.current?.stop();
          recognitionRef.current = null;
        });

        device.on('error', (error) => {
          if (disposed) return;

          setStatus('error');
          const details = [error?.code, error?.message, error?.originalError?.message].filter(Boolean).join(' | ');
          setMessage(details || 'Twilio voice bridge error');
        });

        await device.register();
      } catch (error) {
        if (disposed) return;

        setSpeechOnlyMode(true);
        setStatus('ready');
        setMessage(
          error instanceof Error
            ? `${error.message}. Transcript-only browser mode is active.`
            : 'Failed to initialize browser voice. Transcript-only browser mode is active.'
        );
      }
    };

    void loadDevice();

    return () => {
      disposed = true;
      controller.abort();
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      callRef.current?.disconnect();
      callRef.current = null;
      deviceRef.current?.destroy();
      deviceRef.current = null;
    };
  }, [apiBaseUrl, autoJoin, conferenceName, identity]);

  useEffect(() => {
    if (!conferenceName || (status !== 'connected' && !speechOnlyMode)) {
      return;
    }

    const browserWindow = window as Window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechRecognitionCtor = browserWindow.SpeechRecognition ?? browserWindow.webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setMessage('Browser speech recognition is not available in this browser.');
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'en-US';
    recognition.interimResults = true;
    recognition.continuous = true;
    recognition.maxAlternatives = 1;

    let lastFinalTranscript = '';

    recognition.onresult = async (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? '')
        .join(' ')
        .trim();

      const latest = transcript.slice(lastFinalTranscript.length).trim();
      const finalResult = Array.from(event.results).some((result) => result.isFinal);

      if (finalResult && latest) {
        lastFinalTranscript = transcript;

        try {
          await fetch(`${apiBaseUrl}/api/live/transcript`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ callId: conferenceName, speaker: 'assistant', text: latest })
          });
        } catch {
          // keep the call running even if transcript delivery fails
        }
      }
    };

    recognition.onerror = () => {
      setMessage('Live speech recognition paused.');
    };

    recognition.onend = () => {
      if (status === 'connected' || speechOnlyMode) {
        try {
          recognition.start();
        } catch {
          // ignore restart loops when the browser is no longer listening
        }
      }
    };

    try {
      recognition.start();
      recognitionRef.current = recognition;
      setMessage(`You are live in ${conferenceName}. Speak normally and the transcript will update.`);
    } catch {
      setMessage('Could not start browser speech recognition.');
    }

    return () => {
      recognition.stop();
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
    };
  }, [apiBaseUrl, conferenceName, speechOnlyMode, status]);

  const joinConference = async () => {
    const device = deviceRef.current;

    if (!device || !conferenceName) {
      if (speechOnlyMode && conferenceName) {
        setMessage('Twilio browser voice is unavailable here, but transcript-only mode is active.');
        return;
      }

      setMessage('Wait for the live call to be created first.');
      return;
    }

    try {
      setStatus('connecting');
      setMessage('Connecting your microphone to the live call...');

      const call = await device.connect({ params: { conferenceName } });
      callRef.current = call;

      call.on('accept', () => {
        setStatus('connected');
        setMessage(`You are live in ${conferenceName}.`);
      });

      call.on('disconnect', () => {
        callRef.current = null;
        setStatus('ready');
        setMessage('Disconnected from the live call.');
      });

      call.on('error', (error) => {
        setStatus('error');
        setMessage(error.message ?? 'Live call error');
      });
    } catch (error) {
      setStatus('error');
      setMessage(error instanceof Error ? error.message : 'Failed to join the live call');
    }
  };

  const disconnect = () => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    callRef.current?.disconnect();
    callRef.current = null;
    setStatus('ready');
    setSpeechOnlyMode(true);
    setMessage('Disconnected from the live call. Transcript-only mode remains available.');
  };

  return (
    <div className="rounded-3xl border border-white/10 bg-black/20 p-4 space-y-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="text-sm uppercase tracking-[0.18em] text-white/60">Browser voice bridge</div>
          <div className="mt-1 text-sm text-white/80">Join the same Twilio conference as the outbound customer call.</div>
        </div>
        <span className={`status-pill ${status === 'connected' ? 'bg-emerald-600 text-black' : 'bg-white/6 text-white/80'}`}>
          {status === 'connected' ? 'Live' : status === 'connecting' ? 'Connecting' : status === 'ready' ? 'Ready' : 'Waiting'}
        </span>
      </div>

      <p className="text-sm leading-6 text-white/70">{message}</p>
      {speechOnlyMode ? <div className="text-xs uppercase tracking-[0.18em] text-amber-300/80">Transcript-only fallback active</div> : null}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={joinConference}
          disabled={!conferenceName || status === 'loading-token' || status === 'connecting' || status === 'connected'}
          className="btn-cta"
        >
          {status === 'connecting' ? 'Joining...' : status === 'connected' ? 'Joined' : 'Join live voice'}
        </button>
        <button
          type="button"
          onClick={disconnect}
          disabled={status !== 'connected'}
          className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-medium text-white/80 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Leave call
        </button>
      </div>

      {!conferenceName ? <div className="text-xs uppercase tracking-[0.18em] text-white/40">No active conference yet</div> : null}
    </div>
  );
}