"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { SalesCallInsight } from '@sales-assistant/shared';

export type TranscriptTurn = {
  speaker: 'customer' | 'assistant';
  text: string;
  at: number;
};

export type ApiCall = {
  callId: string;
  audioUrl?: string;
  transcript?: string;
  transcriptTurns?: TranscriptTurn[];
  insight?: SalesCallInsight;
  suggestions?: string[];
};

type LiveCallsContextValue = {
  calls: ApiCall[];
  selectedCallId: string | null;
  setSelectedCallId: (id: string | null) => void;
  refresh: () => void;
  addCall: (call: ApiCall) => void;
};

type LiveCallsProviderProps = {
  apiBaseUrl: string;
  initialCalls: ApiCall[];
  children: React.ReactNode;
};

const LiveCallsContext = createContext<LiveCallsContextValue | null>(null);

export default function LiveCallsProvider({ apiBaseUrl, initialCalls, children }: LiveCallsProviderProps) {
  const [calls, setCalls] = useState(initialCalls);
  const [selectedCallId, setSelectedCallId] = useState<string | null>(null);
  const normalizedApiBaseUrl = apiBaseUrl.replace(/\/$/, '');

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`${normalizedApiBaseUrl}/api/calls`, { cache: 'no-store' });

      if (!response.ok) {
        return;
      }

      const payload = (await response.json()) as { items?: ApiCall[] };
      setCalls(payload.items ?? []);
    } catch {
      // keep the previous snapshot if polling fails
    }
  }, [normalizedApiBaseUrl]);

  const addCall = useCallback((call: ApiCall) => {
    setCalls((prev) => {
      const existingIndex = prev.findIndex((item) => item.callId === call.callId);
      if (existingIndex >= 0) {
        const next = [...prev];
        next[existingIndex] = { ...next[existingIndex], ...call };
        return next;
      }
      return [call, ...prev].slice(0, 8);
    });
    setSelectedCallId(call.callId);
  }, []);

  useEffect(() => {
    void refresh();

    let es: EventSource | null = null;
    try {
      es = new EventSource(`${normalizedApiBaseUrl}/api/realtime/subscribe`);
      es.addEventListener('transcript', (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(String(ev.data)) as { callId: string; turn?: TranscriptTurn; transcript?: string; interim?: boolean };
          setCalls((prev) => {
            const idx = prev.findIndex((c) => c.callId === payload.callId);
            if (idx >= 0) {
              const next = [...prev];
              const existing = next[idx];
              if (payload.turn) {
                const turns = [...(existing.transcriptTurns ?? []), payload.turn];
                next[idx] = { ...existing, transcriptTurns: turns, transcript: payload.transcript ?? existing.transcript };
                return next;
              }

              const newTranscript = String(payload.transcript ?? existing.transcript ?? '');
              let turns = existing.transcriptTurns ?? [];
              if (!payload.interim && newTranscript) {
                turns = [...turns, { speaker: 'customer', text: newTranscript, at: Date.now() }];
              }

              next[idx] = { ...existing, transcript: newTranscript, transcriptTurns: turns };
              return next;
            }

            void refresh();
            return prev;
          });
        } catch {
          // ignore parse errors
        }
      });
      es.addEventListener('suggestion', (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(String(ev.data)) as { callId: string; suggestion: string };
          setCalls((prev) => {
            const idx = prev.findIndex((c) => c.callId === payload.callId);
            if (idx >= 0) {
              const next = [...prev];
              const existing = next[idx];
              const suggestions = [...(existing.suggestions ?? []), payload.suggestion];
              next[idx] = { ...existing, suggestions };
              return next;
            }
            void refresh();
            return prev;
          });
        } catch {
          // ignore parse errors
        }
      });
    } catch {
      es = null;
    }

    const timer = window.setInterval(() => {
      void refresh();
    }, 3000);

    return () => {
      window.clearInterval(timer);
      if (es) es.close();
    };
  }, [refresh, normalizedApiBaseUrl]);

  useEffect(() => {
    if (calls.length === 0) {
      if (selectedCallId !== null) {
        setSelectedCallId(null);
      }
      return;
    }

    if (!selectedCallId || !calls.some((call) => call.callId === selectedCallId)) {
      setSelectedCallId(calls[0].callId);
    }
  }, [calls, selectedCallId]);

  const value = useMemo(() => ({
    calls,
    selectedCallId,
    setSelectedCallId,
    refresh,
    addCall
  }), [calls, selectedCallId, refresh, addCall]);

  return <LiveCallsContext.Provider value={value}>{children}</LiveCallsContext.Provider>;
}

export function useLiveCalls() {
  const context = useContext(LiveCallsContext);

  if (!context) {
    throw new Error('useLiveCalls must be used within LiveCallsProvider');
  }

  return context;
}
