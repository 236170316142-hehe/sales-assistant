"use client";

import { useState } from 'react';
import Topbar from './Topbar';
import Sidebar from './Sidebar';
import AISidebar from './AISidebar';
import MetricCard from './MetricCard';
import LiveCallUI from './LiveCallUI';
import AnalyticsPanel from './AnalyticsPanel';
import DailyCall from './DailyCall';
import MakeCallForm from './MakeCallForm';
import TwilioVoiceBridge from './TwilioVoiceBridge';
import { useLiveCalls } from './LiveCallsProvider';
import { type SalesCallInsight } from '@sales-assistant/shared';

type Props = {
  fallbackInsight: SalesCallInsight;
  apiHealthy: boolean;
  apiBaseUrl: string;
};

export default function DashboardClient({ fallbackInsight, apiHealthy, apiBaseUrl }: Props) {
  const [sendingDemo, setSendingDemo] = useState(false);
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const { calls, addCall } = useLiveCalls();

  const triggerDemo = () => {
    setSendingDemo(true);
    const demoCallId = `DEMO-${Date.now()}`;
    setActiveCallId(demoCallId);
    addCall({
      callId: demoCallId,
      transcriptTurns: [
        { speaker: 'assistant', text: 'Thanks for joining. How can I help your team win today?', at: Date.now() - 55000 },
        { speaker: 'customer', text: 'We need better visibility into pipeline performance and onboarding.', at: Date.now() - 43000 },
        { speaker: 'assistant', text: 'We can provide weekly alerts and guided next steps automatically.', at: Date.now() - 25000 }
      ],
      suggestions: ['Frame value around ramp time', 'Confirm decision stakeholders', 'Offer a quick audit call'],
      insight: {
        callId: demoCallId,
        stage: 'analyzing',
        transcriptLanguage: 'en',
        summary: 'This session demonstrates how live transcript context drives coaching suggestions and next-step recommendations.',
        repScore: 8.4,
        crmStatus: 'pending',
        nextAction: 'Send the follow-up summary and propose a discovery workshop.',
        objections: ['Needs faster onboarding'],
        suggestions: ['Frame value around ramp time', 'Confirm decision stakeholders', 'Offer a quick audit call'],
        alerts: [
          {
            type: 'objection',
            label: 'Onboarding concern',
            detail: 'The prospect raised onboarding speed as a key issue.'
          }
        ]
      }
    });

    window.setTimeout(() => setSendingDemo(false), 400);
  };

  return (
    <div className="min-h-screen flex bg-gradient-to-b from-black/90 to-black">
      <Sidebar />
      <div className="flex-1 flex flex-col">
        <Topbar />

        <div className="flex-1 flex dashboard-gap p-4 md:p-6">
          <div className="container mx-auto max-w-[1500px] flex gap-4 md:gap-6 items-start">
            <main className="flex-1 space-y-6 min-w-0 pb-8">
              <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                <div className="xl:col-span-8 glass-panel card p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="text-xs uppercase tracking-widest text-gray-400">Call Intelligence Cockpit</div>
                      <h2 className="text-display-lg mt-2">One dashboard for sales calls, insights, and follow-ups</h2>
                      <p className="mt-2 text-lead max-w-xl">Track active conversations, surface transcript context, and keep follow-up recommendations within reach.</p>
                      <div className="mt-4 flex flex-col gap-3">
                        <button onClick={triggerDemo} className="btn-cta">{sendingDemo ? 'Generating demo...' : 'Simulate live call'}</button>
                        <div className="rounded-3xl border border-white/10 bg-white/5 p-4">
                          <div className="text-sm uppercase tracking-[0.18em] text-white/60">Twilio call portal</div>
                          <div className="mt-3 text-sm text-white/80">Enter a verified E.164 phone number and connect through Twilio.</div>
                        </div>
                      </div>
                    </div>
                    <div className="hidden md:flex flex-col items-end gap-3">
                      <div className="hero-illustration w-44 h-28" />
                      <div className="inline-flex items-center gap-2 rounded-full border border-white/8 bg-white/5 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-white/70">
                        <span className={`w-2.5 h-2.5 rounded-full ${apiHealthy ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                        {apiHealthy ? 'API online' : 'Demo mode'}
                      </div>
                    </div>
                  </div>
                </div>

                <aside className="xl:col-span-4 metrics-grid">
                  <MetricCard title="Live calls" value={<span className="text-2xl">{calls.length}</span>} hint="now" />
                  <MetricCard title="Rep score" value={<span className="text-2xl">8.6</span>} hint="avg" />
                  <MetricCard title="Objections" value={<span className="text-2xl">2</span>} hint="last 24h" />
                </aside>
              </section>

              <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <div className="xl:col-span-2 space-y-4">
                  <div className="glass-panel card p-4">
                    <LiveCallUI />
                  </div>

                  <div className="glass-panel card p-4">
                    <MakeCallForm
                      onCallStarted={(callSid) => {
                        setActiveCallId(callSid);
                      }}
                    />
                    <div className="mt-4 rounded-3xl border border-white/10 bg-white/5 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm uppercase tracking-[0.18em] text-white/60">Live portal session</div>
                          <div className="mt-1 text-sm text-white/80">Join the outbound Twilio call from the browser and speak through the portal.</div>
                        </div>
                        <span className={`status-pill ${activeCallId ? 'bg-emerald-600 text-black' : 'bg-white/6 text-white/80'}`}>
                          {activeCallId ? 'Connected' : 'Waiting'}
                        </span>
                      </div>

                      <TwilioVoiceBridge
                        apiBaseUrl={apiBaseUrl}
                        conferenceName={activeCallId && !activeCallId.startsWith('DEMO-') ? activeCallId : null}
                      />
                    </div>
                  </div>

                  <div className="glass-panel card p-4">
                    <DailyCall />
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="glass-panel card p-4">
                    <AnalyticsPanel />
                  </div>

                  <div className="glass-panel card p-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-lg font-semibold">Call summary</h3>
                      <span className="status-pill bg-white/6 text-white/80">{fallbackInsight.stage}</span>
                    </div>
                    <p className="mt-3 text-sm leading-6 text-white/80">{fallbackInsight.summary}</p>
                    <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                      <div className="rounded-xl border border-white/6 bg-black/10 p-3">
                        <div className="assistant-small">Rep score</div>
                        <div className="mt-1 text-xl font-semibold text-white">{fallbackInsight.repScore.toFixed(1)}</div>
                      </div>
                      <div className="rounded-xl border border-white/6 bg-black/10 p-3">
                        <div className="assistant-small">CRM</div>
                        <div className="mt-1 text-xl font-semibold text-white">{fallbackInsight.crmStatus}</div>
                      </div>
                    </div>
                    <div className="mt-4 space-y-3">
                      <div className="rounded-xl border border-white/6 bg-black/10 p-3">
                        <div className="assistant-small">Next action</div>
                        <div className="mt-1 text-sm leading-6 text-white/85">{fallbackInsight.nextAction}</div>
                      </div>
                      <div className="rounded-xl border border-white/6 bg-black/10 p-3">
                        <div className="assistant-small">Top objection</div>
                        <div className="mt-1 text-sm leading-6 text-white/85">{fallbackInsight.objections[0] ?? 'None recorded'}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            </main>

            <AISidebar />
          </div>
        </div>
      </div>
    </div>
  );
}
