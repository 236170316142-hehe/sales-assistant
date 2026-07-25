"use client";

import { useMemo } from 'react';
import { useLiveCalls } from './LiveCallsProvider';

type Props = {
  roomUrl?: string;
  autoJoin?: boolean;
};

export default function DailyCall({ roomUrl, autoJoin = true }: Props) {
  const { calls, selectedCallId, setSelectedCallId } = useLiveCalls();
  const activeCall = useMemo(() => calls.find((call) => call.callId === selectedCallId) ?? calls[0] ?? null, [calls, selectedCallId]);

  const transcriptLines = useMemo(() => {
    if (!activeCall?.transcriptTurns?.length) {
      return [
        {
          speaker: 'Rep',
          text: 'No transcript available yet. Trigger a live call or demo to see streaming insights.',
          time: '00:00'
        }
      ];
    }

    return activeCall.transcriptTurns.slice(-6).map((turn) => ({
      speaker: turn.speaker === 'assistant' ? 'Rep' : 'Customer',
      text: turn.text,
      time: new Date(turn.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }));
  }, [activeCall]);

  const suggestions = useMemo(() => {
    if (activeCall?.suggestions?.length) {
      return activeCall.suggestions.slice(-4);
    }
    if (activeCall?.insight?.suggestions?.length) {
      return activeCall.insight.suggestions.slice(-4);
    }
    return ['No active suggestions yet.'];
  }, [activeCall]);

  const stage = activeCall?.insight?.stage ?? 'Ready';
  const repScore = activeCall?.insight?.repScore ?? 0;
  const nextAction = activeCall?.insight?.nextAction ?? 'Awaiting first call signal.';
  const callLabel = activeCall?.callId ? `Session ${activeCall.callId.slice(-8)}` : 'No active session';

  return (
    <div className="glass-panel card p-4">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="text-xs uppercase tracking-widest text-gray-400">Live session</div>
          <h3 className="text-lg font-semibold mt-2">Active call review</h3>
          <p className="mt-2 text-sm text-white/80 max-w-xl">View the current transcript context, coaching cues, and next actions for the selected session.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="status-pill bg-emerald-600 text-black">{stage}</span>
          <span className="status-pill bg-white/6 text-white/80">{callLabel}</span>
        </div>
      </div>

      <div className="mt-5 grid gap-4 xl:grid-cols-[1.65fr_0.95fr]">
        <div className="space-y-4">
          <section className="call-transcript-card">
            <div className="panel-header">
              <div>
                <div className="call-section-title">Transcript highlights</div>
                <div className="assistant-small">Latest lines from the selected sales session</div>
              </div>
              <div className="status-pill bg-white/6 text-white/80">{transcriptLines.length} lines</div>
            </div>
            <div className="panel-separator" />
            <div className="call-transcript-list">
              {transcriptLines.map((line, index) => (
                <div key={`${line.time}-${index}`} className="call-transcript-row">
                  <div className={`call-transcript-speaker ${line.speaker === 'Rep' ? 'is-rep' : 'is-customer'}`}>
                    {line.speaker}
                  </div>
                  <div className="call-transcript-copy">
                    <div className="call-transcript-meta">{line.speaker} · {line.time}</div>
                    <div>{line.text}</div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="call-rail-card">
            <div className="panel-header">
              <div className="call-section-title">Top coaching cues</div>
              <span className="status-pill bg-white/6 text-white/80">{suggestions.length} cues</span>
            </div>
            <div className="mt-3 space-y-3">
              {suggestions.map((suggestion, index) => (
                <div key={index} className="call-suggestion-card">
                  <div className="call-suggestion-copy">{suggestion}</div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="space-y-4">
          <section className="call-rail-card">
            <div className="panel-header">
              <div className="call-section-title">Recent sessions</div>
              <span className="status-pill bg-white/6 text-white/80">{calls.length}</span>
            </div>
            <div className="mt-3 grid gap-2">
              {calls.length > 0 ? (
                calls.map((call) => (
                  <button
                    key={call.callId}
                    type="button"
                    onClick={() => setSelectedCallId(call.callId)}
                    className={`call-list-item ${call.callId === activeCall?.callId ? 'active' : ''}`}
                  >
                    <div className="font-semibold text-white text-sm truncate">{call.callId}</div>
                    <div className="call-list-item-meta">
                      <span>{call.insight?.stage ?? 'Pending'}</span>
                      <span>{call.insight?.repScore ? `${call.insight.repScore.toFixed(1)} score` : 'No score'}</span>
                    </div>
                  </button>
                ))
              ) : (
                <div className="call-empty-state">
                  <div className="call-empty-state-title">No recent sessions</div>
                  <p className="call-empty-state-copy">Simulate a call or wait for the backend to stream the next conversation.</p>
                </div>
              )}
            </div>
          </section>

          <section className="call-rail-card">
            <div className="call-section-title">Session summary</div>
            <div className="mt-4 space-y-3">
              <div className="rounded-xl border border-white/6 bg-black/10 p-3">
                <div className="assistant-small">Next action</div>
                <div className="mt-1 text-sm leading-6 text-white/85">{nextAction}</div>
              </div>
              <div className="rounded-xl border border-white/6 bg-black/10 p-3">
                <div className="assistant-small">Rep score</div>
                <div className="mt-1 text-xl font-semibold text-white">{repScore.toFixed(1)}</div>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}