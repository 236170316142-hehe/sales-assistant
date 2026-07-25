export type CallStage =
  | 'recording'
  | 'transcribing'
  | 'analyzing'
  | 'crm-syncing'
  | 'done';

export type CallAlertType = 'objection' | 'buying-signal' | 'competitor' | 'silence';

export type SalesCallInsight = {
  callId: string;
  stage: CallStage;
  transcriptLanguage: 'hi-en' | 'en' | 'hi';
  summary: string;
  objections: string[];
  repScore: number;
  nextAction: string;
  crmStatus: 'pending' | 'synced' | 'failed';
  suggestions: string[];
  alerts: Array<{
    type: CallAlertType;
    label: string;
    detail: string;
  }>;
};

export type PipelineEvent = {
  callId: string;
  source: 'twilio' | 'plivo' | 'manual';
  event: 'call.started' | 'call.ended' | 'transcript.ready' | 'analysis.ready' | 'crm.updated';
  timestamp: string;
  payload: Record<string, unknown>;
};

export const defaultInsight: SalesCallInsight = {
  callId: 'demo-call',
  stage: 'done',
  transcriptLanguage: 'hi-en',
  summary: 'Demo call analyzed successfully. The rep handled pricing concerns, surfaced urgency, and ended with a clear next step.',
  objections: ['Price is too high', 'Need to compare with an existing vendor'],
  repScore: 8.6,
  nextAction: 'Send pricing summary and book a follow-up demo for the decision maker.',
  crmStatus: 'synced',
  suggestions: [
    'Lead with a brief ROI framing before product depth.',
    'Confirm stakeholder timeline and approval process.',
    'Share a tailored follow-up email within 30 minutes.'
  ],
  alerts: [
    {
      type: 'objection',
      label: 'Pricing pushback',
      detail: 'The prospect requested a cheaper plan comparison.'
    },
    {
      type: 'buying-signal',
      label: 'Budget owner involved',
      detail: 'The caller asked for implementation details and rollout timing.'
    }
  ]
};