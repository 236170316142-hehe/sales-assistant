"use client";

import { useLiveCalls } from './LiveCallsProvider';

export default function LiveCallsTable() {
  const { calls, selectedCallId, setSelectedCallId } = useLiveCalls();

  if (!calls.length) return <div className="space-y-3" />;

  return (
    <div className="space-y-3 mt-4">
      {calls.map((call) => {
        const selected = selectedCallId === call.callId;
        const callIdLabel = call.callId.length > 12 ? call.callId.slice(-12) : call.callId;
        return (
          <div
            key={call.callId}
            onClick={() => setSelectedCallId(call.callId)}
            className={`p-4 rounded-lg border cursor-pointer grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 transition-all ${selected ? 'bg-gradient-to-br from-emerald-500/12 via-black/15 to-sky-500/10 border-emerald-400/30 shadow-[0_12px_38px_rgba(22,160,133,0.12)]' : 'bg-white/[0.03] border-white/6 hover:bg-white/[0.05] hover:border-white/10'}`}
          >
            <div className="min-w-0 truncate">
              <div className="flex items-center gap-2 min-w-0">
                <span className="status-pill bg-emerald-600 text-black shrink-0">Live</span>
                <strong className="block text-sm text-white/95 truncate">{callIdLabel}</strong>
              </div>
              <span className="text-xs text-gray-400 block mt-1 truncate">{call.audioUrl ?? 'No recording URL'}</span>
            </div>

            <div className="text-right sm:pl-4">
              <strong className="block text-lg text-white/95">{call.insight?.repScore?.toFixed?.(1) ?? '—'}</strong>
              <span className="text-xs text-gray-400 block mt-1 max-w-[24rem] sm:ml-auto">{call.insight?.summary ?? (call.transcript ? 'Transcript captured, generating analysis...' : 'Awaiting analysis')}</span>
              {call.transcript ? <span className="text-xs text-gray-500 block mt-2">{call.transcript.slice(0, 140)}{call.transcript.length > 140 ? '...' : ''}</span> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
