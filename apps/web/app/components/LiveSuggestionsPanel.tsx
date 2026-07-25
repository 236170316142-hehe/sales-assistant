"use client";

import { useLiveCalls } from './LiveCallsProvider';

export default function LiveSuggestionsPanel() {
  const { calls, selectedCallId } = useLiveCalls();
  const selected = calls.find((c) => c.callId === selectedCallId) ?? calls[0] ?? null;
  const suggestions = selected?.suggestions ?? [];

  return (
    <aside className="assistant-panel assistant-compact">
      <div className="panel-header">
        <span className="text-xs uppercase tracking-widest text-sky-300">AI Suggestions</span>
        <strong className="assistant-small text-white/80">{suggestions.length} live</strong>
      </div>
      <div className="panel-separator" />

      <div className="mt-2 space-y-2">
        {suggestions.length > 0 ? (
          suggestions.slice().reverse().map((s, i) => (
            <div key={i} className="assistant-item">
              <div className="flex items-start justify-between">
                <p className="text-sm text-white/90 m-0">{s}</p>
                <span className="assistant-small">3s ago</span>
              </div>
              <div className="mt-2 flex gap-2">
                <button className="btn-cta btn-xs">Use</button>
                <button className="btn-secondary btn-xs">Dismiss</button>
              </div>
            </div>
          ))
        ) : (
          <p className="text-sm text-gray-400">No live suggestions yet. Suggestions appear during the call.</p>
        )}
      </div>
    </aside>
  );
}
