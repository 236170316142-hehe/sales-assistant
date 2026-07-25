"use client";

import React from 'react';

export default function TranscriptPanel({ transcript }: { transcript?: Array<{ speaker: string; text: string; time: string }> }) {
  const rows = transcript ?? [
    { speaker: 'Rep', text: 'We can help cut onboarding time and remove manual follow-up work.', time: '10:02' },
    { speaker: 'Prospect', text: 'Price is the main concern, and we need to compare this against the current vendor.', time: '10:03' },
    { speaker: 'Rep', text: 'Let me share a pricing breakdown and a rollout plan for the team.', time: '10:04' }
  ];

  return (
    <div className="rounded-xl card p-3 bg-gradient-to-br from-black/50 via-black/30 to-emerald-950/12 border-white/6">
      <div className="panel-header">
        <h3 className="text-display-sm font-semibold">Live Transcript</h3>
        <div className="status-pill bg-emerald-600 text-black">Real-time</div>
      </div>
      <div className="panel-separator" />

      <div className="mt-2 space-y-3 max-h-[320px] overflow-auto pr-2">
        {rows.map((r, i) => (
          <div key={i} className={`flex gap-3 items-start ${r.speaker === 'Rep' ? 'justify-end' : 'justify-start'}`}>
            {r.speaker !== 'Rep' && (
              <div className="avatar-sm bg-black/30 border border-white/6 flex items-center justify-center text-xs font-bold text-white">P</div>
            )}

            <div className={`max-w-[74%] p-3 rounded-xl border ${r.speaker === 'Rep' ? 'bg-emerald-500/10 text-white border-emerald-400/12' : 'bg-white/[0.03] text-gray-100 border-white/6'}`}>
              <div className="text-muted mb-1 uppercase tracking-[0.16em] text-[11px]">{r.speaker} • {r.time}</div>
              <div className="text-lead text-white/88">{r.text}</div>
            </div>

            {r.speaker === 'Rep' && (
              <div className="avatar-sm bg-gradient-to-tr from-[#3ee3a0] to-[#63b3ff] flex items-center justify-center text-xs font-bold text-black">S</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
