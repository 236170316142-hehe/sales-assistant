"use client";

import React, { useMemo } from 'react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { useLiveCalls } from './LiveCallsProvider';

const COLORS = ['#10B981', '#475569'];

function scoreSentiment(text: string) {
  const normalized = text.toLowerCase();
  if (/pricing|budget|expensive|later|delay|not now|concern/.test(normalized)) return 35;
  if (/question|compare|vendor|issue|clarify|unclear/.test(normalized)) return 48;
  if (/yes|great|book|schedule|next step|agreed|sounds good/.test(normalized)) return 72;
  return 58;
}

export default function AnalyticsPanel() {
  const { calls, selectedCallId } = useLiveCalls();
  const selected = calls.find((call) => call.callId === selectedCallId) ?? calls[0] ?? null;

  const chartData = useMemo(() => {
    const turns = selected?.transcriptTurns ?? [];
    if (!turns.length) {
      return [
        { name: 'Start', sentiment: 58 },
        { name: 'Mid', sentiment: 61 },
        { name: 'Close', sentiment: 66 }
      ];
    }

    return turns.slice(-5).map((turn, index) => ({
      name: `T${index + 1}`,
      sentiment: scoreSentiment(turn.text)
    }));
  }, [selected]);

  const assistantWords = selected?.transcriptTurns?.filter((turn) => turn.speaker === 'assistant').reduce((total, turn) => total + turn.text.split(/\s+/).filter(Boolean).length, 0) ?? 0;
  const customerWords = selected?.transcriptTurns?.filter((turn) => turn.speaker === 'customer').reduce((total, turn) => total + turn.text.split(/\s+/).filter(Boolean).length, 0) ?? 0;
  const totalWords = Math.max(assistantWords + customerWords, 1);
  const pieData = [
    { name: 'Talk', value: Math.round((assistantWords / totalWords) * 100) || 0 },
    { name: 'Listen', value: Math.round((customerWords / totalWords) * 100) || 0 }
  ];

  return (
    <div className="rounded-xl card p-3 bg-gradient-to-br from-black/50 via-black/30 to-sky-950/12 border-white/6">
      <div className="panel-header">
        <h3 className="text-display-sm font-semibold">Analytics</h3>
        <div className="status-pill bg-white/6 text-white/80">{selected?.callId ? 'Live' : 'Overview'}</div>
      </div>
      <div className="panel-separator" />

      <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-3">
        <div style={{ width: '100%', height: 140 }}>
          <ResponsiveContainer>
            <LineChart data={chartData}>
              <XAxis dataKey="name" stroke="#9bb0a7" tickLine={false} axisLine={false} />
              <YAxis stroke="#9bb0a7" tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ background: 'rgba(7,16,15,0.94)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, color: '#e8f3ee' }} />
              <Line type="monotone" dataKey="sentiment" stroke="#4fa6e9" strokeWidth={3} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div style={{ width: '100%', height: 140 }}>
          <ResponsiveContainer>
            <PieChart>
              <Pie data={pieData} dataKey="value" outerRadius={52} fill="#8884d8">
                {pieData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
