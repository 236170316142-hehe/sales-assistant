"use client";

import React from 'react';

export default function MetricCard({ title, value, hint }: { title: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="card p-4 bg-gradient-to-br from-black/45 via-black/30 to-emerald-950/15 border-white/6">
      <div className="h-1 w-10 rounded-full bg-gradient-to-r from-emerald-400 to-sky-400 mb-4" />
      <div className="flex items-center justify-between">
        <div className="text-muted uppercase tracking-wider font-semibold">{title}</div>
        <div className="status-pill bg-white/6 text-white/80">{hint}</div>
      </div>
      <div className="mt-3 flex items-end justify-between">
        <div className="text-display font-extrabold text-white/95">{value}</div>
        <div className="text-muted">Δ +3.2%</div>
      </div>
    </div>
  );
}
