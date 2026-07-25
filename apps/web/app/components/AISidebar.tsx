"use client";

import { useMemo } from 'react';
import { useLiveCalls } from './LiveCallsProvider';

export default function AISidebar() {
  const { calls, selectedCallId } = useLiveCalls();
  const activeCall = useMemo(() => calls.find((call) => call.callId === selectedCallId) ?? null, [calls, selectedCallId]);

  const activeSuggestion = activeCall?.suggestions?.[0] ?? activeCall?.insight?.suggestions?.[0] ?? 'No suggestion available';
  const activeStage = activeCall?.insight?.stage ?? 'Idle';
  const activeRepScore = activeCall?.insight?.repScore?.toFixed(1) ?? '--';

  return (
    <aside className="assistant-compact assistant-panel hidden xl:flex flex-col p-2 gap-2 bg-gradient-to-b from-black/55 to-black/25 border-white/6">
      <div className="assistant-item bg-black/20 border-white/6">
        <div className="assistant-header">
          <div className="text-sm font-semibold tracking-[0.08em]">AI Assistant</div>
          <div className="status-pill bg-emerald-600 text-black">Realtime</div>
        </div>
        <div className="mt-2 space-y-2">
          <div className="assistant-item bg-white/[0.03] border-white/6">Suggest response: “{activeSuggestion}”</div>
          <div className="assistant-item bg-white/[0.03] border-white/6">Stage: {activeStage}</div>
          <div className="assistant-item bg-white/[0.03] border-white/6">Rep score: {activeRepScore}</div>
        </div>
      </div>
      <div className="assistant-item bg-black/20 border-white/6">
        <div className="text-sm font-semibold">Quick Actions</div>
        <div className="mt-2 flex flex-col gap-2">
          <button className="btn-secondary btn-xs">Send summary</button>
          <button className="btn-secondary btn-xs">Log follow-up</button>
        </div>
      </div>
    </aside>
  );
}
