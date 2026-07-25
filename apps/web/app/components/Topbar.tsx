"use client";

import React from 'react';

export default function Topbar() {
  return (
    <header className="topbar-shell glass-panel bg-black/35">
      <div className="topbar-left">
        <div className="text-xs uppercase tracking-[0.22em] text-muted whitespace-nowrap">Workspace</div>
        <div className="status-pill bg-emerald-600 text-black">Acme Corp</div>
        <div className="status-pill bg-white/6 text-white/80">Region: IN</div>
      </div>

      <div className="topbar-right">
        <div className="relative flex-1 max-w-full md:max-w-[420px] min-w-0">
          <input aria-label="Search" placeholder="Search calls, contacts, insights..." className="w-full md:w-80 rounded-xl border border-white/6 bg-black/20 px-3 py-2 text-sm text-white placeholder:text-[#6f857c] shadow-inner shadow-black/20 focus:outline-none focus:border-emerald-400/30" />
        </div>
        <button className="btn-secondary whitespace-nowrap">Notifications</button>
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#3ee3a0] to-[#63b3ff] text-black flex items-center justify-center font-bold">V</div>
          <div className="text-sm">Vidhi</div>
        </div>
      </div>
    </header>
  );
}
