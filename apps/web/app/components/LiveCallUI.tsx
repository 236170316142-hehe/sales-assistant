"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { useLiveCalls } from './LiveCallsProvider';

function deriveSentiment(text: string) {
  const normalized = text.toLowerCase();

  if (!normalized) return 'Neutral';
  if (/pricing|budget|expensive|concern|risk|delay|later|not now/.test(normalized)) return 'Cautious';
  if (/yes|great|proceed|demo|next step|schedule|book|sounds good/.test(normalized)) return 'Positive';
  if (/confused|unclear|question|compare|competitor|issue/.test(normalized)) return 'Mixed';
  return 'Neutral';
}

export default function LiveCallUI() {
  const { calls, selectedCallId } = useLiveCalls();
  const [elapsed, setElapsed] = useState(0);

  const activeCall = useMemo(() => calls.find((call) => call.callId === selectedCallId) ?? calls[0] ?? null, [calls, selectedCallId]);
  const isLive = Boolean(activeCall);
  const transcriptLines = useMemo(() => {
    if (activeCall?.transcriptTurns?.length) {
      return activeCall.transcriptTurns.slice(-3).map((turn) => ({
        speaker: turn.speaker === 'assistant' ? 'Rep' : 'Customer',
        text: turn.text,
        time: new Date(turn.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }));
    }

    return [
      { speaker: 'Rep', text: 'Hi Sarah, thanks for taking the time today.', time: '10:02' },
      { speaker: 'Customer', text: 'Of course. I wanted to ask about Enterprise pricing.', time: '10:03' },
      { speaker: 'Rep', text: 'Sure. It starts at $499/mo and includes onboarding.', time: '10:04' },
    ];
  }, [activeCall]);
  const suggestionCards = useMemo(() => {
    const items = activeCall?.suggestions?.slice(-3) ?? [];
    if (items.length > 0) {
      return items.map((text, index) => {
        const labels = ['Price objection', 'Empathy', 'Close'];
        return {
          label: labels[index] ?? 'Tip',
          text,
        };
      });
    }

    return [
      { label: 'Price objection', text: 'For 12 people, our Growth plan at $199/mo is a perfect fit.' },
      { label: 'Empathy', text: "Budget is always a factor - can I walk you through what's included?" },
      { label: 'Close', text: 'Want to start a 14-day free trial, no card needed?' },
    ];
  }, [activeCall]);

  const transcriptStats = useMemo(() => {
    const assistantTurns = activeCall?.transcriptTurns?.filter((turn) => turn.speaker === 'assistant') ?? [];
    const customerTurns = activeCall?.transcriptTurns?.filter((turn) => turn.speaker === 'customer') ?? [];
    const assistantWords = assistantTurns.reduce((total, turn) => total + turn.text.split(/\s+/).filter(Boolean).length, 0);
    const customerWords = customerTurns.reduce((total, turn) => total + turn.text.split(/\s+/).filter(Boolean).length, 0);
    const totalWords = Math.max(assistantWords + customerWords, 1);
    const repPct = Math.round((assistantWords / totalWords) * 100);
    const customerPct = Math.max(0, 100 - repPct);
    const combinedText = [...assistantTurns, ...customerTurns].map((turn) => turn.text).join(' ');

    return {
      repPct,
      customerPct,
      sentiment: deriveSentiment(activeCall?.insight?.summary ?? combinedText),
    };
  }, [activeCall]);

  const statCards = useMemo(() => ([
    { label: 'Objections', value: String(Math.max(1, transcriptLines.filter((line) => line.speaker === 'Customer').length)), sub: 'Today' },
    { label: 'Duration', value: `${Math.floor(elapsed / 60).toString().padStart(2, '0')}:${(elapsed % 60).toString().padStart(2, '0')}`, sub: 'Live' },
    { label: 'Suggestions', value: String(Math.max(3, suggestionCards.length * 2)), sub: 'Realtime' },
    { label: 'Close signal', value: `${Math.min(92, 54 + transcriptLines.length * 6)}%`, sub: 'AI' },
  ]), [elapsed, suggestionCards.length, transcriptLines.length]);

  useEffect(() => {
    if (!activeCall) {
      setElapsed(0);
      return;
    }

    setElapsed(0);
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [activeCall?.callId]);

  const format = (s: number) => {
    const mm = Math.floor(s / 60).toString().padStart(2, '0');
    const ss = (s % 60).toString().padStart(2, '0');
    return `${mm}:${ss}`;
  };

  const callIdLabel = activeCall?.callId ? (activeCall.callId.length > 16 ? `${activeCall.callId.slice(0, 6)}...${activeCall.callId.slice(-6)}` : activeCall.callId) : 'Waiting for call';

  return (
    <div className="call-board call-surface">
      <div className="call-board-header">
        <div className="flex items-center gap-3 min-w-0">
          <div className="call-brand-mark">SA</div>
          <div className="min-w-0">
            <div className="call-board-kicker">SalesAI</div>
            <div className="call-board-title">{isLive ? 'Live call' : 'Call workspace'}</div>
          </div>
          <span className={`status-pill ${isLive ? 'bg-emerald-600 text-black' : 'bg-white/6 text-white/80'}`}>{isLive ? 'Live call' : 'Idle'}</span>
          <span className="status-pill bg-white/6 text-white/80">{format(elapsed)}</span>
        </div>

        <div className="call-board-actions">
          <button className="call-icon-button" aria-label="Settings">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8a4 4 0 100 8 4 4 0 000-8zm8 4a8 8 0 01-.16 1.6l2.01 1.57-2 3.46-2.4-.75a8.1 8.1 0 01-1.4.8l-.35 2.5h-4l-.35-2.5a8.1 8.1 0 01-1.4-.8l-2.4.75-2-3.46 2.01-1.57A8 8 0 014 12c0-.54.06-1.08.16-1.6L2.15 8.83l2-3.46 2.4.75c.44-.32.9-.59 1.4-.8L8.3 2.82h4l.35 2.5c.5.21.96.48 1.4.8l2.4-.75 2 3.46-2.01 1.57c.1.52.16 1.06.16 1.6z" />
            </svg>
          </button>
          <button className="call-icon-button" aria-label="Users">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-1a4 4 0 00-5-3.87M9 20H4v-1a4 4 0 015-3.87m8-4.13a4 4 0 10-8 0 4 4 0 008 0zM17 6a3 3 0 11-6 0 3 3 0 016 0zM9 6a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
          <button className="call-icon-button" aria-label="Share">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v12m0-12l4 4m-4-4L8 7M5 21h14a2 2 0 002-2v-6" />
            </svg>
          </button>
          <button className="call-icon-button call-icon-button-wide call-action-secondary">End call</button>
        </div>
      </div>

      <div className="call-board-grid">
        <div className="call-stage-column">
          <div className="call-stage-grid">
            <div className="call-stage-tile call-stage-tile-selected">
              <div className="call-stage-avatar call-stage-avatar-primary">SR</div>
              <div className="call-stage-chip">You (Rep)</div>
              <div className="call-stage-controls">
                <button className="call-mini-button" aria-label="Mute rep">M</button>
                <button className="call-mini-button" aria-label="Toggle camera">C</button>
              </div>
            </div>
            <div className="call-stage-tile">
              <div className="call-stage-avatar call-stage-avatar-secondary">SC</div>
              <div className="call-stage-chip">Sarah (Customer)</div>
              <div className="call-stage-controls">
                <button className="call-mini-button" aria-label="Mute customer">V</button>
              </div>
            </div>
          </div>

          <div className="call-transcript-card">
            <div className="panel-header">
              <div>
                <div className="call-section-title">Live transcript</div>
                <div className="assistant-small">Realtime coaching notes and turn-by-turn context</div>
              </div>
              <div className="status-pill bg-white/6 text-white/80">{callIdLabel}</div>
            </div>
            <div className="panel-separator" />

            <div className="call-transcript-list">
              {transcriptLines.map((line, index) => (
                <div key={`${line.time}-${index}`} className="call-transcript-row">
                  <div className={`call-transcript-speaker ${line.speaker === 'Rep' ? 'is-rep' : 'is-customer'}`}>{line.speaker}</div>
                  <div className="call-transcript-copy">
                    <div className="call-transcript-meta">{line.speaker} | {line.time}</div>
                    <div>{line.text}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="call-trend-row">
              <div className="call-mini-stat">
                <div className="call-mini-stat-label">Talk ratio</div>
                <div className="call-mini-bar">
                  <span style={{ width: `${transcriptStats.repPct}%` }} />
                </div>
                <div className="call-mini-stat-foot"><span>Rep {transcriptStats.repPct}%</span><span>Customer {transcriptStats.customerPct}%</span></div>
              </div>
              <div className="call-mini-stat">
                <div className="call-mini-stat-label">Sentiment</div>
                <div className="call-mini-bar is-warn">
                  <span style={{ width: `${transcriptStats.sentiment === 'Positive' ? 82 : transcriptStats.sentiment === 'Mixed' ? 58 : transcriptStats.sentiment === 'Cautious' ? 42 : 50}%` }} />
                </div>
                <div className="call-mini-stat-foot"><span>{transcriptStats.sentiment}</span></div>
              </div>
            </div>
          </div>
        </div>

        <div className="call-rail-column">
          <div className="call-rail-card">
            <div className="call-section-title with-icon">AI Suggestions</div>
            <div className="call-rail-stack">
              {suggestionCards.map((suggestion) => (
                <div key={suggestion.label} className="call-suggestion-card">
                  <div className="call-suggestion-tag">{suggestion.label}</div>
                  <div className="call-suggestion-copy">{suggestion.text}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="call-rail-card">
            <div className="call-section-title with-icon">Call stats</div>
            <div className="call-stats-grid">
              {statCards.map((item) => (
                <div key={item.label} className="call-stat-tile">
                  <div className="call-stat-value">{item.value}</div>
                  <div className="call-stat-label">{item.label}</div>
                  <div className="call-stat-sub">{item.sub}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="call-rail-card">
            <div className="call-section-title with-icon">Call notes</div>
            <textarea placeholder="Add notes during the call..." className="call-notes" />
          </div>
        </div>
      </div>
    </div>
  );
}
