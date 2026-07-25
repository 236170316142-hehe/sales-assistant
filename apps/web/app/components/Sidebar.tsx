"use client";

import React from 'react';

const NavItem = ({ children }: { children: React.ReactNode }) => (
  <div className="btn-nav text-sm">{children}</div>
);

export default function Sidebar() {
  return (
    <aside className="w-56 shrink-0 px-3 py-4 border-r border-white/4 hidden lg:flex flex-col gap-6 bg-black/20 glass-panel">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#3ee3a0] to-[#63b3ff] flex items-center justify-center font-extrabold text-black">SA</div>
        <div>
          <div className="font-bold text-white tracking-[0.08em]">SalesAI</div>
          <div className="text-xs text-muted uppercase tracking-[0.18em]">Call Intelligence</div>
        </div>
      </div>

      <nav className="flex flex-col gap-2 mt-4">
        <NavItem>Dashboard</NavItem>
        <NavItem>Live Calls</NavItem>
        <NavItem>AI Studio</NavItem>
        <NavItem>Analytics</NavItem>
        <NavItem>CRM</NavItem>
        <NavItem>Reports</NavItem>
        <NavItem>Settings</NavItem>
      </nav>

      <div className="mt-auto">
        <div className="text-xs text-muted">Copyright SalesAI</div>
      </div>
    </aside>
  );
}
