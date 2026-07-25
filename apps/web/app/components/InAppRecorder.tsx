"use client";

import { useEffect, useRef, useState } from 'react';

type Props = {
  apiBaseUrl: string;
  callId?: string | null;
  autoStart?: boolean;
  onSessionStart?: (callId: string) => void;
};

export default function InAppRecorder({ apiBaseUrl, callId, autoStart = false, onSessionStart }: Props) {
  const [running, setRunning] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const callIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close();
      if (mediaRef.current && mediaRef.current.state !== 'inactive') mediaRef.current.stop();
    };
  }, []);

  useEffect(() => {
    if (!autoStart || running) return;

    void start();
    // Intentionally depend on the portal call ID so a new call can auto-join the recorder.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, callId]);

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const api = apiBaseUrl.replace(/^http/, 'ws').replace(/\/$/, '');
      const wsUrl = `${api}/ws/audio`;
      let ws: WebSocket | null = null;
      let attempts = 0;
      const sessionCallId = callId ?? `local-${Date.now()}`;
      callIdRef.current = sessionCallId;
      onSessionStart?.(sessionCallId);
      let lastSeq = 0;
      const connect = () => {
        attempts += 1;
        ws = new WebSocket(wsUrl);
        ws.binaryType = 'arraybuffer';
        wsRef.current = ws;

        ws.onopen = () => {
          attempts = 0;
          // send init with callId and resumeSeq if reconnecting
          ws!.send(JSON.stringify({ type: 'init', callId: sessionCallId, useDeepgram: true, resumeSeq: lastSeq }));
        };

        ws.onclose = () => {
          // try reconnect with backoff up to 6 attempts
          if (attempts < 7) {
            const delay = Math.min(5000, 300 * attempts);
            setTimeout(connect, delay);
          }
        };

        ws.onerror = () => {
          // noop, close will trigger reconnect
        };
      };

      connect();
      

      const mr = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      mediaRef.current = mr;

      let seq = 0;
      mr.addEventListener('dataavailable', (ev) => {
        try {
          if (ev.data && ev.data.size > 0 && wsRef.current) {
            // send a small JSON header with sequence id then send binary
            const header = JSON.stringify({ type: 'chunk', seq: ++seq });
            lastSeq = seq;
            // send header even if socket is not yet open; it'll be dropped by the browser if closed
            try { wsRef.current.send(header); } catch {}
            try { wsRef.current.send(ev.data); } catch {
              // if send fails, we'll rely on reconnect buffering on server
            }
          }
        } catch (err) {
          // swallow
        }
      });

      mr.addEventListener('stop', () => {
        if (wsRef.current) {
          try { wsRef.current.send(JSON.stringify({ type: 'finalize', callId: sessionCallId, contentType: 'audio/webm' })); } catch {}
        }
      });

      mr.start(1000); // emit 1s chunks
      setRunning(true);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('Failed to start recorder', err);
    }
  };

  const stop = () => {
    if (mediaRef.current && mediaRef.current.state !== 'inactive') mediaRef.current.stop();
    setRunning(false);
  };

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <button onClick={() => (running ? stop() : start())} style={{ padding: '10px 14px', borderRadius: 8 }}>
          {running ? 'Stop recording' : 'Start in-app recording'}
        </button>
        <span style={{ color: 'var(--muted)' }}>{running ? 'Recording…' : 'Idle'}</span>
      </div>
    </div>
  );
}
