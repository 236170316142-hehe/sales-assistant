import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import http from 'http';
import { fileURLToPath } from 'url';
// @ts-ignore - optional dev dependency, runtime-only
import { WebSocketServer } from 'ws';
import { initMongo, isMongoConnected, mongoUpsertCall, mongoGetAllCalls, mongoGetCall } from './db/mongo.js';
import fs from 'fs';
import path from 'path';
import { v2 as cloudinary } from 'cloudinary';
import twilio from 'twilio';
import { defaultInsight, type PipelineEvent, type SalesCallInsight } from '@sales-assistant/shared';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });
// Fallback: when running under tools that change __dirname, try workspace-relative .env
if (!process.env.TWILIO_API_KEY || !process.env.TWILIO_API_SECRET || !process.env.TWILIO_TWIML_APP_SID) {
  const fallback = path.resolve(process.cwd(), 'apps/api/.env');
  try {
    if (fs.existsSync(fallback)) {
      dotenv.config({ path: fallback });
    }
  } catch (e) {
    // ignore fallback errors
  }
}

export type TranscriptTurn = {
  speaker: 'customer' | 'assistant';
  text: string;
  at: number;
};

export type CallRecord = {
  callId: string;
  audioUrl?: string;
  transcript?: string;
  transcriptTurns?: TranscriptTurn[];
  insight?: SalesCallInsight;
  createdAt: number;
};

export type TwilioRecordingPayload = {
  RecordingUrl?: string;
  recording_url?: string;
  audio_url?: string;
  CallSid?: string;
  call_sid?: string;
};

export type PlivoRecordingPayload = {
  RecordUrl?: string;
  RecordingUrl?: string;
  record_url?: string;
  recording_url?: string;
  CallUUID?: string;
  call_uuid?: string;
  RequestUUID?: string;
  request_uuid?: string;
};

type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

type ChatProviderConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  timeoutMs: number;
  temperature?: number;
  maxTokens?: number;
  label: string;
};

const nvidiaBaseUrl = (process.env.NVIDIA_BASE_URL ?? 'https://integrate.api.nvidia.com/v1').replace(/\/$/, '');
const nvidiaModel = process.env.NVIDIA_MODEL ?? 'meta/llama-3.1-70b-instruct';

function buildChatEndpoint(baseUrl: string) {
  return `${baseUrl.replace(/\/$/, '')}/chat/completions`;
}

async function requestChatCompletion({ baseUrl, apiKey, model, messages, timeoutMs, temperature = 0, maxTokens = 256, label }: ChatProviderConfig): Promise<string | null> {
  const controller = new AbortController();
  const timeout = timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const response = await fetch(buildChatEndpoint(baseUrl), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens }),
      signal: controller.signal
    });

    const payload = await response.json().catch(() => null);

    if (!response.ok || payload?.error) {
      // eslint-disable-next-line no-console
      console.warn(`${label} chat request failed`, payload?.error ?? response.statusText);
      return null;
    }

    const content = payload?.choices?.[0]?.message?.content;
    return typeof content === 'string' ? content.trim() : null;
  } catch (error) {
    if ((error as Error)?.name !== 'AbortError') {
      // eslint-disable-next-line no-console
      console.warn(`${label} chat request failed`, error);
    }
    return null;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function parseInsightContent(content: string | null | undefined) {
  if (!content) return null;

  try {
    return JSON.parse(content);
  } catch {
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) return null;

    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

async function getLLMReply(text: string, timeoutMs: number): Promise<string> {
  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: 'You are a concise sales coach. Return one short actionable coaching suggestion for the rep.'
    },
    {
      role: 'user',
      content: `Customer said: ${text}\n\nReturn a single, practical suggestion.`
    }
  ];

  const nvidiaKey = process.env.NVIDIA_API_KEY;
  if (nvidiaKey) {
    const reply = await requestChatCompletion({
      baseUrl: nvidiaBaseUrl,
      apiKey: nvidiaKey,
      model: nvidiaModel,
      messages,
      timeoutMs,
      temperature: 0.2,
      maxTokens: 96,
      label: 'NVIDIA'
    });

    if (reply) {
      return reply;
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    const reply = await requestChatCompletion({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: openaiKey,
      model: 'gpt-4o',
      messages,
      timeoutMs,
      temperature: 0.2,
      maxTokens: 96,
      label: 'OpenAI'
    });

    if (reply) {
      return reply;
    }
  }

  const lower = text.toLowerCase();
  if (lower.includes('price') || lower.includes('cost') || lower.includes('expensive')) {
    return "Our starting enterprise plans are flexible and map directly to onboarding resources. We offer migration assistance at no extra cost.";
  }
  if (lower.includes('compare') || lower.includes('competitor') || lower.includes('vendor')) {
    return "SalesAI is built from the ground up to support high-fidelity Hindi-English hybrid calls with instantaneous real-time transcription and automatic CRM syncing.";
  }
  return "That sounds interesting. Let's schedule a deep-dive call with the product head to coordinate the rollout plan.";
}

const app = express();
app.use(express.json({ limit: '2mb' }));

const corsOrigins = new Set(
  [
    process.env.CORS_ORIGIN,
    'http://localhost:3000',
    'http://localhost:3001',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:3001'
  ].filter((value): value is string => Boolean(value))
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }

      if (
        corsOrigins.has(origin) ||
        /^https?:\/\/localhost:\d+$/.test(origin) ||
        /^https?:\/\/127\.0\.0\.1:\d+$/.test(origin) ||
        /^https:\/\/.*\.trycloudflare\.com$/.test(origin)
      ) {
        callback(null, true);
        return;
      }

      callback(new Error(`CORS blocked for origin ${origin}`));
    }
  })
);

// Simple request logger to aid debugging during local development
app.use((req, _res, next) => {
  // eslint-disable-next-line no-console
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

const port = Number(process.env.PORT ?? 4000);
const publicBaseUrl = process.env.PUBLIC_BASE_URL ?? `http://localhost:${port}`;
const callProvider = (process.env.CALL_PROVIDER ?? 'twilio').toLowerCase();
const twilioAccountSid = process.env.TWILIO_ACCOUNT_SID;
const twilioAuthToken = process.env.TWILIO_AUTH_TOKEN;
const twilioApiKeySid = process.env.TWILIO_API_KEY;
const twilioApiSecret = process.env.TWILIO_API_SECRET;
const twilioPhoneNumber = process.env.TWILIO_PHONE_NUMBER;
const plivoAuthId = process.env.PLIVO_AUTH_ID;
const plivoAuthToken = process.env.PLIVO_AUTH_TOKEN;
const plivoPhoneNumber = process.env.PLIVO_PHONE_NUMBER ?? process.env.PLIVO_SOURCE_NUMBER;

function getTwilioClient() {
  if (twilioAccountSid && twilioAuthToken) {
    if (!twilioAccountSid.startsWith('AC')) {
      return { client: null, error: 'TWILIO_ACCOUNT_SID must start with AC' };
    }

    return { client: twilio(twilioAccountSid, twilioAuthToken), error: null };
  }

  if (twilioAccountSid && twilioApiKeySid && twilioApiSecret) {
    return { client: twilio(twilioApiKeySid, twilioApiSecret, { accountSid: twilioAccountSid }), error: null };
  }

  return {
    client: null,
    error: 'TWILIO_ACCOUNT_SID with TWILIO_AUTH_TOKEN, or TWILIO_ACCOUNT_SID with TWILIO_API_KEY and TWILIO_API_SECRET, are required'
  };
}

function getPlivoConfig() {
  if (!plivoAuthId || !plivoAuthToken) {
    return { ok: false as const, error: 'PLIVO_AUTH_ID and PLIVO_AUTH_TOKEN are required' };
  }

  if (!plivoPhoneNumber) {
    return { ok: false as const, error: 'PLIVO_PHONE_NUMBER is required' };
  }

  return {
    ok: true as const,
    authId: plivoAuthId,
    authToken: plivoAuthToken,
    from: plivoPhoneNumber
  };
}

function ensureAuthorizedCallRequest(request: express.Request, response: express.Response) {
  const proxySecret = process.env.CALL_PROXY_SECRET;
  if (!proxySecret) return true;

  const callerSecret = request.header('x-call-secret');
  if (callerSecret !== proxySecret) {
    response.status(401).json({ error: 'Unauthorized call request' });
    return false;
  }

  return true;
}

const runPipeline = (callId: string): SalesCallInsight => ({
  ...defaultInsight,
  callId,
  stage: 'done',
  crmStatus: 'synced'
});

function escapeXml(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"')
    .replace(/'/g, '&apos;');
}

function buildTwilioConferenceXml(conferenceName: string) {
  const safeConferenceName = escapeXml(conferenceName);

  const streamUrl = `${publicBaseUrl.replace(/^https?:/, 'wss:')}/ws/twilio-media`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Start>
    <Stream url="${streamUrl}" />
  </Start>
  <Dial>
    <Conference
      startConferenceOnEnter="true"
      endConferenceOnExit="false"
      record="record-from-start"
      recordingStatusCallback="${publicBaseUrl}/api/webhooks/twilio"
      recordingStatusCallbackMethod="POST"
    >${safeConferenceName}</Conference>
  </Dial>
</Response>`;
}

function buildPlivoAnswerXml() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Record recordSession="true" callbackUrl="${publicBaseUrl}/api/plivo/recording" callbackMethod="POST" fileFormat="mp3" />
  <!-- Plivo will record the customer sales call for downstream transcript and AI suggestions. -->
</Response>`;
}

// ---------- Call store (file-backed) ----------
const dataDir = process.env.DATA_DIR ?? 'data';
const callsFile = path.join(dataDir, 'calls.json');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

if (!fs.existsSync(callsFile)) {
  fs.writeFileSync(callsFile, JSON.stringify([]));
}

// configure cloudinary if present
if (process.env.CLOUDINARY_URL) {
  try {
    cloudinary.config({ secure: true });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('Cloudinary config failed', err);
  }
}

function readCalls(): CallRecord[] {
  try {
    const txt = fs.readFileSync(callsFile, 'utf-8');
    const parsed = JSON.parse(txt || '[]');
    if (Array.isArray(parsed)) return parsed as CallRecord[];
    return [];
  } catch {
    return [];
  }
}

function writeDebugFile(name: string, obj: any) {
  try {
    const dir = path.join(dataDir, 'transcribe-debug');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const filename = `${Date.now()}-${name.replace(/[^a-z0-9\-]/gi, '_')}.json`;
    fs.writeFileSync(path.join(dir, filename), JSON.stringify(obj, null, 2));
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('Failed to write debug file', err);
  }
}

function writeCalls(items: CallRecord[]) {
  fs.writeFileSync(callsFile, JSON.stringify(items, null, 2));
}

function upsertCall(callId: string, audioUrl?: string, insight?: SalesCallInsight, patch: Partial<CallRecord> = {}) {
  const items = readCalls();
  const idx = items.findIndex((i) => i.callId === callId);
  const existing = idx >= 0 ? items[idx] : null;

  const entry: CallRecord = {
    callId,
    ...(audioUrl !== undefined ? { audioUrl } : {}),
    ...(insight !== undefined ? { insight } : {}),
    createdAt: existing?.createdAt ?? Date.now(),
    ...patch
  };

  if (idx >= 0) items[idx] = { ...items[idx], ...entry };
  else items.unshift(entry);

  writeCalls(items);

  // mirror to MongoDB if enabled and connected
  if (process.env.MONGODB_URI && isMongoConnected()) {
    void mongoUpsertCall(callId, audioUrl, insight as SalesCallInsight, patch).catch((e: unknown) => {
      // eslint-disable-next-line no-console
      console.warn('mongoUpsertCall failed', e);
    });
  }
}

function getAllCalls(): CallRecord[] {
  const rows = readCalls();
  return rows.map((r) => ({
    callId: r.callId,
    audioUrl: r.audioUrl,
    insight: r.insight,
    transcript: r.transcript,
    transcriptTurns: r.transcriptTurns,
    createdAt: r.createdAt
  }));
}

function getCall(callId: string) {
  const rows = readCalls();
  const r = rows.find((x) => x.callId === callId);
  return r ?? null;
}

// If MONGODB_URI provided, initialize connection at startup
if (process.env.MONGODB_URI) {
  initMongo(process.env.MONGODB_URI).catch((err: unknown) => {
    // eslint-disable-next-line no-console
    console.warn('Mongo init failed', err);
  });
}

// ---------- Transcript + analysis ----------
function appendTranscriptTurn(callId: string, speaker: TranscriptTurn['speaker'], text: string) {
  const existing = getCall(callId) as CallRecord | null;
  const transcriptTurns = [...(existing?.transcriptTurns ?? []), { speaker, text, at: Date.now() }];
  const transcript = transcriptTurns.map((turn) => `${turn.speaker === 'assistant' ? 'AI' : 'User'}: ${turn.text}`).join('\n');
  upsertCall(callId, existing?.audioUrl, existing?.insight, { transcriptTurns, transcript });

  // Notify SSE subscribers about the new turn
  try {
    sendSseEvent(callId, 'transcript', { callId, turn: transcriptTurns[transcriptTurns.length - 1], transcript });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('SSE notify failed', err);
  }

  // Also kick off a short LLM live-suggestion request (non-blocking)
  try {
    void getLLMReply(text, 2500).then((reply) => {
      if (!reply) return;
      try {
        sendSseEvent(callId, 'suggestion', { callId, suggestion: reply });
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn('SSE suggestion notify failed', err);
      }
    }).catch((err) => {
      // eslint-disable-next-line no-console
      console.warn('Live suggestion generation failed', err);
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('Live suggestion background error', err);
  }
}

app.post('/api/live/transcript', express.json(), (req, res) => {
  const callId = typeof req.body?.callId === 'string' ? req.body.callId.trim() : '';
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const speaker = req.body?.speaker === 'customer' ? 'customer' : 'assistant';

  if (!callId || !text) {
    res.status(400).json({ error: 'callId and text are required' });
    return;
  }

  appendTranscriptTurn(callId, speaker, text);
  res.json({ ok: true });
});

// Simple in-memory SSE clients keyed by callId or 'all'
const sseClients: Map<string, Set<express.Response>> = new Map();

function sendSseEvent(callId: string, event: string, payload: any) {
  const sendToSet = (set?: Set<express.Response>) => {
    if (!set) return;
    for (const res of Array.from(set)) {
      try {
        res.write(`event: ${event}\n`);
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      } catch (err) {
        // ignore write errors; client cleanup happens on close
      }
    }
  };

  sendToSet(sseClients.get(callId));
  sendToSet(sseClients.get('all'));
}

async function fetchTwilioRecording(audioUrl: string): Promise<{ buffer: Buffer; contentType?: string } | null> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  try {
    const headers: Record<string, string> = {};
    if (accountSid && authToken) {
      headers.Authorization = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`;
    }

    const response = await fetch(audioUrl, { headers });

    if (!response.ok) {
      return null;
    }

    const contentType = response.headers.get('content-type') ?? undefined;
    const buffer = Buffer.from(await response.arrayBuffer());
    return { buffer, contentType };
  } catch {
    return null;
  }
}

async function transcribeRecordingBuffer(buffer: Buffer, contentType?: string): Promise<string | null> {
  const assemblyKey = process.env.ASSEMBLYAI_API_KEY;
  if (assemblyKey) {
    try {
      const uploadResp = await fetch('https://api.assemblyai.com/v2/upload', {
        method: 'POST',
        headers: {
          Authorization: assemblyKey,
          'Content-Type': contentType ?? 'application/octet-stream'
        },
        body: new Uint8Array(buffer)
      });

      if (uploadResp.ok) {
        const uploadJson = await uploadResp.json();
        const uploadUrl = uploadJson?.upload_url;

        if (uploadUrl) {
          const createResp = await fetch('https://api.assemblyai.com/v2/transcript', {
            method: 'POST',
            headers: {
              Authorization: assemblyKey,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ audio_url: uploadUrl, speech_models: [process.env.ASSEMBLYAI_MODEL ?? 'universal-3-pro'] })
          });

          if (createResp.ok) {
            const createJson = await createResp.json();
            const transcriptId = createJson.id;

            if (transcriptId) {
              for (let i = 0; i < 30; i++) {
                const pollResp = await fetch(`https://api.assemblyai.com/v2/transcript/${transcriptId}`, {
                  headers: { Authorization: assemblyKey }
                });
                const status = await pollResp.json();
                if (status.status === 'completed') return status.text ?? '';
                if (status.status === 'failed') break;
                await new Promise((res) => setTimeout(res, 1000));
              }
            }
          }
        }
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('AssemblyAI transcription failed', err);
    }
  }

  const deepgramKey = process.env.DEEPGRAM_API_KEY;
  if (deepgramKey) {
    try {
      const dgModel = process.env.DEEPGRAM_MODEL ?? 'nova';
      const dgUrl = `https://api.deepgram.com/v1/listen?model=${encodeURIComponent(dgModel)}&punctuate=true`;
      const dgResp = await fetch(dgUrl, {
        method: 'POST',
        headers: {
          Authorization: `Token ${deepgramKey}`,
          'Content-Type': contentType ?? 'audio/wav'
        },
        body: new Uint8Array(buffer)
      });
      if (dgResp.ok) {
        const dgJson = await dgResp.json();
        const transcript = dgJson?.results?.channels?.[0]?.alternatives?.[0]?.transcript;
        if (transcript) return transcript;
      } else {
        const txt = await dgResp.text().catch(() => '<no-body>');
        // eslint-disable-next-line no-console
        console.warn(`Deepgram API returned status ${dgResp.status}`, txt.slice ? txt.slice(0, 1000) : txt);
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('Deepgram transcription failed', err);
    }
  }

  return null;
}

// Remove known provider/telephony banners and noisy phrases from transcripts
function sanitizeTranscript(text: string | null | undefined): string {
  if (!text) return '';
  let s = String(text);
  const patterns = [
    /you have a trial account[\s\S]*?upgrade to a full account\.?/i,
    /you can remove this message at any time by upgrading to a full account\.?/i,
    /you have a trial account\.?/i,
    /press any key to execute your code\.?/i,
    /press any key to continue\.?/i,
    /we are sorry, an application error has occurred\.?/i,
    /this call may be recorded for quality and training purposes\.?/i,
    /goodbye\.?$/i
  ];

  for (const p of patterns) {
    s = s.replace(p, '');
  }

  // remove extra whitespace/newlines
  s = s.replace(/\s{2,}/g, ' ').trim();
  return s;
}

async function analyzeTranscript(callId: string, transcript: string, audioUrl?: string) {
  // Sanitize transcript to remove known provider banners/noise (e.g., Twilio trial messages)
  const cleaned = sanitizeTranscript(transcript);

  const analysis = await analyzeTranscriptWithModel(callId, cleaned);
  const insight = analysis.insight;

  upsertCall(callId, audioUrl, insight as SalesCallInsight, { transcript: cleaned });
  return insight as SalesCallInsight;
}

async function analyzeTranscriptWithModel(callId: string, transcript: string) {
  const system = 'You are an assistant that analyzes sales call transcripts. Return a JSON object with keys: summary (short text), objections (array of strings), repScore (number 0-10), nextAction (short text), suggestions (array of strings), alerts (array of {type,label,detail}). Only return valid JSON in the assistant response.';
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    { role: 'user', content: `Transcript:\n\n${transcript}` }
  ];

  const nvidiaKey = process.env.NVIDIA_API_KEY;
  if (nvidiaKey) {
    const content = await requestChatCompletion({
      baseUrl: nvidiaBaseUrl,
      apiKey: nvidiaKey,
      model: nvidiaModel,
      messages,
      timeoutMs: 8000,
      temperature: 0,
      maxTokens: 800,
      label: 'NVIDIA'
    });

    const parsed = parseInsightContent(content);
    if (parsed) {
      return {
        insight: {
          callId,
          stage: 'done',
          transcriptLanguage: 'hi-en',
          summary: parsed.summary ?? '',
          objections: parsed.objections ?? [],
          repScore: typeof parsed.repScore === 'number' ? parsed.repScore : 0,
          nextAction: parsed.nextAction ?? '',
          crmStatus: 'pending',
          suggestions: parsed.suggestions ?? [],
          alerts: parsed.alerts ?? []
        } as SalesCallInsight,
        raw: parsed
      };
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey) {
    const content = await requestChatCompletion({
      baseUrl: 'https://api.openai.com/v1',
      apiKey: openaiKey,
      model: 'gpt-4o',
      messages,
      timeoutMs: 8000,
      temperature: 0,
      maxTokens: 800,
      label: 'OpenAI'
    });

    const parsed = parseInsightContent(content);
    if (parsed) {
      return {
        insight: {
          callId,
          stage: 'done',
          transcriptLanguage: 'hi-en',
          summary: parsed.summary ?? '',
          objections: parsed.objections ?? [],
          repScore: typeof parsed.repScore === 'number' ? parsed.repScore : 0,
          nextAction: parsed.nextAction ?? '',
          crmStatus: 'pending',
          suggestions: parsed.suggestions ?? [],
          alerts: parsed.alerts ?? []
        } as SalesCallInsight,
        raw: parsed
      };
    }
  }

  return { insight: generateFallbackInsight(callId, transcript), raw: null };
}

async function transcribeAndAnalyze(callId: string, audioUrl: string) {
  // eslint-disable-next-line no-console
  console.log('[transcribeAndAnalyze] start', { callId, audioUrl });

  try {
    const transcript = await getTranscriptForAudio(audioUrl);

    // eslint-disable-next-line no-console
    console.log('[transcribeAndAnalyze] transcript result', { callId, transcriptLen: transcript?.length ?? 0 });

    upsertCall(callId, audioUrl, undefined, { transcript });

    const insight = await analyzeTranscript(callId, transcript, audioUrl);

    // eslint-disable-next-line no-console
    console.log('[transcribeAndAnalyze] stored transcript+insight for', { callId });

    // If OpenAI + Pinecone configured, create embedding and upsert to Pinecone
    const openaiKey = process.env.OPENAI_API_KEY;
    const pineKey = process.env.PINECONE_API_KEY;
    const pineIndex = process.env.PINECONE_INDEX;
    if (openaiKey && pineKey && pineIndex) {
      try {
        const embedResp = await fetch('https://api.openai.com/v1/embeddings', {
          method: 'POST',
          headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: 'text-embedding-3-small', input: transcript })
        });
        const embedJson = await embedResp.json();
        const vector = embedJson?.data?.[0]?.embedding;

        if (vector) {
          const indexUrl = pineIndex.startsWith('http') ? pineIndex : `https://${pineIndex}.svc.pinecone.io`;
          const upsertUrl = indexUrl.endsWith('/') ? `${indexUrl}vectors/upsert` : `${indexUrl}/vectors/upsert`;
          await fetch(upsertUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Api-Key': pineKey },
            body: JSON.stringify({ vectors: [{ id: callId, values: vector, metadata: { callId } }] })
          });
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn('Pinecone upsert failed', err);
      }
    }

    // Forward to CRM if configured
    const crmUrl = process.env.CRM_WEBHOOK_URL;
    if (crmUrl) {
      try {
        await fetch(crmUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ callId, insight })
        });
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn('CRM forward failed', err);
      }
    }

    return insight as SalesCallInsight;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('transcribeAndAnalyze error', err);
    const fallback = runPipeline(callId);
    upsertCall(callId, audioUrl, fallback);
    return fallback;
  }
}

async function processTwilioRecording(body: TwilioRecordingPayload) {
  const recordingUrl = body?.RecordingUrl || body?.recording_url || body?.audio_url;
  const callId = body?.CallSid || body?.call_sid || `tw-${Date.now()}`;

  // eslint-disable-next-line no-console
  console.log('[webhook/twilio] payload', { callId, recordingUrl, keys: Object.keys(body ?? {}) });

  if (!recordingUrl) {
    upsertCall(callId, undefined, undefined, { transcript: getCall(callId)?.transcript ?? '' });
    return { ok: false as const, error: 'RecordingUrl is required' };
  }

  upsertCall(callId, recordingUrl, undefined, {
    transcript: getCall(callId)?.transcript ?? '',
    transcriptTurns: getCall(callId)?.transcriptTurns ?? []
  });

  // Do transcription + analysis in background
  void transcribeAndAnalyze(callId, recordingUrl)
    .then((realInsight) => {
      if (realInsight) upsertCall(callId, recordingUrl, realInsight);
    })
    .catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[webhook/twilio] background analysis failed', err);
    });

  return { ok: true as const, callId, recordingUrl };
}

async function processPlivoRecording(body: PlivoRecordingPayload) {
  const recordingUrl = body?.RecordUrl || body?.RecordingUrl || body?.record_url || body?.recording_url;
  const callId = body?.CallUUID || body?.call_uuid || body?.RequestUUID || body?.request_uuid || `plivo-${Date.now()}`;

  // eslint-disable-next-line no-console
  console.log('[webhook/plivo] payload', { callId, recordingUrl, keys: Object.keys(body ?? {}) });

  if (!recordingUrl) {
    upsertCall(callId, undefined, undefined, { transcript: getCall(callId)?.transcript ?? '' });
    return { ok: false as const, error: 'RecordUrl is required' };
  }

  upsertCall(callId, recordingUrl, undefined, {
    transcript: getCall(callId)?.transcript ?? '',
    transcriptTurns: getCall(callId)?.transcriptTurns ?? []
  });

  void transcribeAndAnalyze(callId, recordingUrl)
    .then((realInsight) => {
      if (realInsight) upsertCall(callId, recordingUrl, realInsight);
    })
    .catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[webhook/plivo] background analysis failed', err);
    });

  return { ok: true as const, callId, recordingUrl };
}

app.post('/api/webhooks/twilio', express.urlencoded({ extended: true }), async (request, response) => {
  const result = await processTwilioRecording(request.body as TwilioRecordingPayload);

  if (!result.ok) {
    const callId = (request.body as TwilioRecordingPayload)?.CallSid ?? (request.body as TwilioRecordingPayload)?.call_sid;
    if (callId) {
      // transcript-only finalize (if transcript exists from live agent turns)
      void finalizeCallFromTranscript(callId).catch((err) => {
        // eslint-disable-next-line no-console
        console.warn(`Fallback finalize failed for ${callId}`, err);
      });
    }

    response.status(200).json({
      ok: true,
      warning: result.error ?? 'Recording URL missing; attempted transcript fallback.'
    });
    return;
  }

  response.sendStatus(200);
});

app.post('/api/plivo/recording', express.urlencoded({ extended: true }), async (request, response) => {
  const result = await processPlivoRecording(request.body as PlivoRecordingPayload);

  if (!result.ok) {
    const callId =
      (request.body as PlivoRecordingPayload)?.CallUUID ??
      (request.body as PlivoRecordingPayload)?.call_uuid ??
      (request.body as PlivoRecordingPayload)?.RequestUUID ??
      (request.body as PlivoRecordingPayload)?.request_uuid;

    if (callId) {
      void finalizeCallFromTranscript(callId).catch((err) => {
        // eslint-disable-next-line no-console
        console.warn(`Fallback finalize failed for ${callId}`, err);
      });
    }

    response.status(200).json({
      ok: true,
      warning: result.error ?? 'Recording URL missing; attempted transcript fallback.'
    });
    return;
  }

  response.sendStatus(200);
});

async function finalizeCallFromTranscript(callId: string) {
  const existing = getCall(callId) as CallRecord | null;
  if (!existing) {
    // eslint-disable-next-line no-console
    console.log('[finalizeCallFromTranscript] skip: missing call record', { callId });
    return;
  }

  const transcript = existing?.transcript?.trim() ?? '';

  if (!transcript) {
    // eslint-disable-next-line no-console
    console.log('[finalizeCallFromTranscript] skip: missing transcript', { callId });
    return;
  }

  const alreadyFinalized = existing.insight && typeof existing.insight.summary === 'string' && !!existing.insight.summary.trim();
  if (alreadyFinalized) {
    // eslint-disable-next-line no-console
    console.log('[finalizeCallFromTranscript] skip: already finalized', { callId });
    return;
  }

  try {
    // eslint-disable-next-line no-console
    console.log('[finalizeCallFromTranscript] running analysis', { callId, transcriptLen: transcript.length });
    await analyzeTranscript(callId, transcript, existing.audioUrl);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(`Transcript-only analysis failed for ${callId}`, err);
  }
}

app.post('/api/twilio/recording-complete', express.urlencoded({ extended: true }), async (request, response) => {
  const result = await processTwilioRecording(request.body as TwilioRecordingPayload);

  if (!result.ok) {
    response.status(400).json({ error: result.error });
    return;
  }

  response.type('text/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?><Response><Say>Recording captured.</Say><Hangup/></Response>`
  );
});

app.all('/api/plivo/answer', (_request, response) => {
  response.type('text/xml').send(buildPlivoAnswerXml());
});

app.post('/api/plivo/hangup', express.urlencoded({ extended: true }), async (request, response) => {
  const body = request.body as Record<string, string | undefined>;
  const callId = body.CallUUID ?? body.call_uuid ?? body.RequestUUID ?? body.request_uuid;

  if (callId) {
    void finalizeCallFromTranscript(callId).catch((err) => {
      // eslint-disable-next-line no-console
      console.warn(`Plivo hangup finalize failed for ${callId}`, err);
    });
  }

  response.sendStatus(200);
});

app.post('/api/plivo/calls', express.json(), async (request, response) => {
  const to = typeof request.body?.to === 'string' ? request.body.to : undefined;

  if (!ensureAuthorizedCallRequest(request, response)) {
    return;
  }

  if (publicBaseUrl.includes('localhost') || publicBaseUrl.includes('127.0.0.1')) {
    response.status(400).json({
      error: 'PUBLIC_BASE_URL must be a public HTTPS URL so Plivo can reach your answer and recording callbacks.'
    });
    return;
  }

  const config = getPlivoConfig();
  if (!config.ok) {
    response.status(400).json({ error: config.error });
    return;
  }

  if (!to) {
    response.status(400).json({ error: 'to is required' });
    return;
  }

  try {
    const auth = Buffer.from(`${config.authId}:${config.authToken}`).toString('base64');
    const plivoResponse = await fetch(`https://api.plivo.com/v1/Account/${config.authId}/Call/`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: config.from,
        to,
        answer_url: `${publicBaseUrl}/api/plivo/answer`,
        answer_method: 'POST',
        hangup_url: `${publicBaseUrl}/api/plivo/hangup`,
        hangup_method: 'POST'
      })
    });

    const payload = (await plivoResponse.json().catch(() => null)) as
      | { request_uuid?: string; error?: string; message?: string }
      | null;

    if (!plivoResponse.ok) {
      response.status(plivoResponse.status).json({
        error: payload?.error ?? payload?.message ?? 'Failed to create Plivo call'
      });
      return;
    }

    const callId = payload?.request_uuid ?? `plivo-${Date.now()}`;
    upsertCall(callId, undefined, undefined, {
      transcript: '',
      transcriptTurns: []
    });

    response.json({ ok: true, callSid: callId, status: 'queued', provider: 'plivo' });
  } catch (error) {
    response.status(500).json({ error: 'Failed to create Plivo call', detail: String(error) });
  }
});

app.post('/api/twilio/calls', express.json(), async (request, response) => {
  const to = typeof request.body?.to === 'string' ? request.body.to : undefined;

  if (!ensureAuthorizedCallRequest(request, response)) {
    return;
  }

  if (publicBaseUrl.includes('localhost') || publicBaseUrl.includes('127.0.0.1')) {
    response.status(400).json({
      error: 'PUBLIC_BASE_URL must be a public HTTPS URL (ngrok/localtunnel) so Twilio can reach the recording webhook'
    });
    return;
  }

  const { client: twilioClient, error } = getTwilioClient();
  if (!twilioClient || !twilioPhoneNumber) {
    response.status(400).json({ error: error ?? 'TWILIO_PHONE_NUMBER is required' });
    return;
  }

  if (!to) {
    response.status(400).json({ error: 'to is required' });
    return;
  }

  try {
    const callOptions = {
      to,
      from: twilioPhoneNumber,
      url: `${publicBaseUrl}/api/twilio/voice`,
      method: 'POST',
      record: false,
      statusCallback: `${publicBaseUrl}/api/twilio/call-status`,
      statusCallbackMethod: 'POST',
      statusCallbackEvent: ['initiated', 'ringing', 'answered', 'completed']
    };

    const call = await twilioClient.calls.create(callOptions as Parameters<typeof twilioClient.calls.create>[0]);

    upsertCall(call.sid, undefined, undefined, {
      transcript: '',
      transcriptTurns: []
    });

    response.json({ ok: true, callSid: call.sid, status: call.status });
  } catch (error) {
    const detail = String(error);
    const normalized = detail.toLowerCase();

    if (normalized.includes('unverified') && normalized.includes('trial')) {
      response.status(400).json({
        error: 'Twilio trial restriction: destination number is not verified.',
        detail:
          'Trial accounts can only call verified numbers. Verify the destination in Twilio Console under Verified Caller IDs, or upgrade your Twilio account.'
      });
      return;
    }

    if (normalized.includes('permission') || normalized.includes('not authorized')) {
      response.status(400).json({
        error: 'Twilio dialing permission blocked for this destination.',
        detail: 'Enable Geo Permissions for the destination country in Twilio Voice settings.'
      });
      return;
    }

    response.status(500).json({ error: 'Failed to create Twilio call', detail });
  }
});

app.post('/api/twilio/voice', express.urlencoded({ extended: true }), (request, response) => {
  const body = request.body as Record<string, string | undefined>;
  const conferenceName = body.conferenceName ?? body.ConferenceName ?? body.CallSid ?? body.callSid ?? 'sales-assistant-live-call';

  response.type('text/xml').send(buildTwilioConferenceXml(conferenceName));
});

app.post('/api/twilio/call-status', express.urlencoded({ extended: true }), async (request, response) => {
  const body = request.body as Record<string, string | undefined>;
  const callId = body.CallSid ?? body.call_sid;
  const callStatus = (body.CallStatus ?? body.call_status ?? '').toLowerCase();

  if (!callId) {
    response.sendStatus(200);
    return;
  }

  if (callStatus === 'completed') {
    void finalizeCallFromTranscript(callId).catch((err) => {
      // eslint-disable-next-line no-console
      console.warn(`Call status finalize failed for ${callId}`, err);
    });
  }

  response.sendStatus(200);
});

// SSE subscribe endpoint for realtime updates. Optional query `callId` filters to a specific call.
app.get('/api/realtime/subscribe', (req, res) => {
  const callId = String(req.query.callId ?? 'all');

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const set = sseClients.get(callId) ?? new Set<express.Response>();
  set.add(res);
  sseClients.set(callId, set);

  req.on('close', () => {
    const s = sseClients.get(callId);
    if (s) {
      s.delete(res);
      if (s.size === 0) sseClients.delete(callId);
    }
  });
});

// Simple health endpoint for clients
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, time: Date.now() });
});

app.get('/api/demo/call', (_req, res) => {
  const demoCallId = `DEMO-${Date.now()}`;
  res.json({
    callId: demoCallId,
    stage: 'analyzing',
    transcriptLanguage: 'en',
    summary: 'This demo call preview shows how live transcription and coaching suggestions appear in the dashboard.',
    objections: ['Needs clearer ROI justification'],
    repScore: 8.3,
    nextAction: 'Send a follow-up email with feature comparisons and pricing tiers.',
    crmStatus: 'pending',
    suggestions: [
      'Reinforce value around total cost of ownership.',
      'Ask about the decision timeline.',
      'Offer a guided implementation plan.'
    ],
    alerts: [
      {
        type: 'objection',
        label: 'Price concern',
        detail: 'The prospect asked for a lower-cost alternative with the same capabilities.'
      }
    ]
  });
});

app.get('/health-details', (_req, res) => {
  res.json({
    ok: true,
    time: Date.now(),
    services: {
      callProvider,
      plivoVoice: Boolean(plivoAuthId && plivoAuthToken && plivoPhoneNumber),
      twilioVoice: Boolean(
        twilioPhoneNumber && twilioAccountSid && ((twilioAuthToken && twilioAccountSid.startsWith('AC')) || (twilioApiKeySid && twilioApiSecret))
      ),
      twilioClient: Boolean(process.env.TWILIO_API_KEY && process.env.TWILIO_API_SECRET && process.env.TWILIO_TWIML_APP_SID),
      deepgram: Boolean(process.env.DEEPGRAM_API_KEY),
      nvidia: Boolean(process.env.NVIDIA_API_KEY),
      openai: Boolean(process.env.OPENAI_API_KEY),
      mongodb: Boolean(process.env.MONGODB_URI),
      publicBaseUrl: publicBaseUrl,
    },
  });
});

// Twilio capability token endpoint for browser-based softphone (Twilio Client)
app.post('/api/twilio/token', express.json(), (req, res) => {
  const identity = typeof req.body?.identity === 'string' && req.body.identity.trim() ? req.body.identity.trim() : `user-${Date.now()}`;

  const apiKey = process.env.TWILIO_API_KEY;
  const apiSecret = process.env.TWILIO_API_SECRET;
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const outgoingAppSid = process.env.TWILIO_TWIML_APP_SID;

  if (!apiKey || !apiSecret || !accountSid || !outgoingAppSid) {
    res.status(500).json({
      error: 'TWILIO_API_KEY, TWILIO_API_SECRET, TWILIO_ACCOUNT_SID and TWILIO_TWIML_APP_SID are required to mint browser voice tokens'
    });
    return;
  }

  try {
    // AccessToken + VoiceGrant
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const AccessToken = (twilio as any).jwt.AccessToken;
    const VoiceGrant = AccessToken.VoiceGrant;

    if (!identity) {
      res.status(400).json({ error: 'identity is required to mint Twilio tokens' });
      return;
    }

    // Twilio's AccessToken throws if identity is missing.
    // Provide it in constructor options when possible.
    const token = new AccessToken(accountSid, apiKey, apiSecret, { ttl: 3600, identity });
    token.identity = identity;


    const grant = new VoiceGrant({ outgoingApplicationSid: outgoingAppSid, incomingAllow: true });
    token.addGrant(grant);

    const jwt = token.toJwt();
    res.json({ ok: true, token: jwt, identity });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('Failed to create Twilio token', err);
    res.status(500).json({ error: 'Failed to create Twilio token' });
  }
});

// Deepgram transcription endpoint (stub or proxy)
app.post('/api/deepgram/transcribe', express.json(), async (req, res) => {
  const deepgramKey = process.env.DEEPGRAM_API_KEY;
  const audioUrl = typeof req.body?.audio_url === 'string' ? req.body.audio_url : undefined;
  const text = typeof req.body?.text === 'string' ? req.body.text : undefined;

  // If a text payload is provided, return it as "transcript" for demo purposes
  if (text && !deepgramKey) {
    res.json({ ok: true, transcript: text, provider: 'demo' });
    return;
  }

  if (!audioUrl) {
    res.status(400).json({ error: 'audio_url is required unless providing demo text' });
    return;
  }

  try {
    const fetched = await fetch(audioUrl);
    if (!fetched.ok) return res.status(502).json({ error: 'Failed to fetch audio from provided audio_url' });
    const buffer = Buffer.from(await fetched.arrayBuffer());

    // reuse existing helper to transcribe
    const transcript = await transcribeRecordingBuffer(buffer, fetched.headers.get('content-type') ?? 'audio/wav');
    if (!transcript) return res.status(500).json({ error: 'Transcription failed' });
    res.json({ ok: true, transcript, provider: deepgramKey ? 'deepgram' : 'assemblyai' });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('Deepgram proxy error', err);
    res.status(500).json({ error: 'Transcribe proxy failed' });
  }
});

function generateFallbackInsight(callId: string, transcript: string): SalesCallInsight {
  const lower = (transcript || '').toLowerCase();

  let repScore = 8.2;
  if (callId) {
    let hash = 0;
    for (let i = 0; i < callId.length; i++) {
      hash = callId.charCodeAt(i) + ((hash << 5) - hash);
    }
    repScore = 7.0 + Math.abs(hash % 26) / 10;
  }

  const objections: string[] = [];
  const suggestions: string[] = [];
  const alerts: SalesCallInsight['alerts'] = [];
  let summary = 'The call was successfully routed and answered. The customer engaged in standard inquiries.';
  let nextAction = 'Follow up with a summary email.';

  if (lower.includes('price') || lower.includes('cost') || lower.includes('budget') || lower.includes('expensive')) {
    objections.push('Price is too high');
    suggestions.push('Lead with a brief ROI framing before product depth.');
    alerts.push({
      type: 'objection',
      label: 'Pricing pushback',
      detail: 'The prospect requested a cheaper plan comparison.'
    });
    summary = 'The prospect raised budget and price objections. The rep acknowledged their concern and offered to follow up with a tailored pricing tier.';
    nextAction = 'Send pricing summary and book a follow-up demo for the decision maker.';
  }

  if (lower.includes('later') || lower.includes('objection') || lower.includes('compare') || lower.includes('existing') || lower.includes('vendor')) {
    objections.push('Need to compare with an existing vendor');
    suggestions.push('Highlight unique value propositions and migration support.');
    alerts.push({
      type: 'competitor',
      label: 'Competitor mentioned',
      detail: 'The prospect is comparing features against an existing vendor.'
    });
    if (summary.startsWith('The call was')) {
      summary = 'The prospect expressed a need to compare the product against their current vendor. The rep explained the differences and benefits.';
    }
    nextAction = 'Email case studies highlighting migration ease and ROI over competitors.';
  }

  if (lower.includes('schedule') || lower.includes('meeting') || lower.includes('demo') || lower.includes('call back')) {
    alerts.push({
      type: 'buying-signal',
      label: 'Budget owner involved',
      detail: 'The caller asked for implementation details and rollout timing.'
    });
    suggestions.push('Share a calendar link immediately after the call.');
    nextAction = 'Schedule a follow-up call with the decision maker.';
  }

  if (objections.length === 0) objections.push('Timeline alignment');
  if (suggestions.length === 0) {
    suggestions.push('Confirm stakeholder timeline and approval process.');
    suggestions.push('Share a tailored follow-up email within 30 minutes.');
  }
  if (alerts.length === 0) {
    alerts.push({
      type: 'buying-signal',
      label: 'Budget owner involved',
      detail: 'The caller asked for implementation details and rollout timing.'
    });
  }

  return {
    callId,
    stage: 'done',
    transcriptLanguage: 'hi-en',
    summary,
    objections,
    repScore,
    nextAction,
    crmStatus: 'synced',
    suggestions,
    alerts
  };
}

// Helper to transcribe audio using AssemblyAI or Deepgram.
// If transcription fails, return empty transcript (NO fake transcript).
async function getTranscriptForAudio(audioUrl: string): Promise<string> {
  const downloadedRecording = await fetchTwilioRecording(audioUrl);

  if (downloadedRecording) {
    const bufferTranscript = await transcribeRecordingBuffer(downloadedRecording.buffer, downloadedRecording.contentType);
    if (bufferTranscript) return bufferTranscript;
  }

  const assemblyKey = process.env.ASSEMBLYAI_API_KEY;
  if (assemblyKey) {
    try {
      const createResp = await fetch('https://api.assemblyai.com/v2/transcript', {
        method: 'POST',
        headers: {
          Authorization: assemblyKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ audio_url: audioUrl, speech_models: [process.env.ASSEMBLYAI_MODEL ?? 'universal-3-pro'] })
      });

      if (createResp.ok) {
        const createJson = await createResp.json();
        const transcriptId = createJson.id;

        if (transcriptId) {
          for (let i = 0; i < 30; i++) {
            const pollResp = await fetch(`https://api.assemblyai.com/v2/transcript/${transcriptId}`, {
              headers: { Authorization: assemblyKey }
            });
            const status = await pollResp.json();
            if (status.status === 'completed') return status.text;
            if (status.status === 'failed') break;
            await new Promise((res) => setTimeout(res, 1000));
          }
        }
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('AssemblyAI transcription failed', err);
    }
  }

  const deepgramKey = process.env.DEEPGRAM_API_KEY;
  if (deepgramKey) {
    try {
      const dgModel = process.env.DEEPGRAM_MODEL ?? 'nova';
      const dgUrl = `https://api.deepgram.com/v1/listen?model=${encodeURIComponent(dgModel)}&punctuate=true`;
      const dgResp = await fetch(dgUrl, {
        method: 'POST',
        headers: {
          Authorization: `Token ${deepgramKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ url: audioUrl })
      });

      if (dgResp.ok) {
        const dgJson = await dgResp.json();
        const transcript = dgJson?.results?.channels?.[0]?.alternatives?.[0]?.transcript;
        if (transcript) return transcript;
      } else {
        const txt = await dgResp.text().catch(() => '<no-body>');
        // eslint-disable-next-line no-console
        console.warn(`Deepgram API returned status ${dgResp.status}`, txt.slice ? txt.slice(0, 1000) : txt);
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('Deepgram transcription failed', err);
    }
  }

  // eslint-disable-next-line no-console
  console.warn('All transcription services failed. Returning empty transcript.');
  return '';
}

// Transcription endpoint: accepts { audio_url }
app.post('/api/transcribe', async (request, response) => {
  const audioUrl = typeof request.body?.audio_url === 'string'
    ? request.body.audio_url
    : typeof request.query?.audio_url === 'string'
    ? String(request.query.audio_url)
    : undefined;
  const debug = (request.query?.debug === 'true') || request.body?.debug === true;
  if (!audioUrl) {
    response.status(400).json({ error: 'audio_url is required' });
    return;
  }

  const raw: Record<string, any> = {};

  try {
    // First try authenticated download + byte-based transcription
    const downloaded = await fetchTwilioRecording(audioUrl);
    if (downloaded) {
      raw.download = { contentType: downloaded.contentType, size: downloaded.buffer.length };
      const bufferTranscript = await transcribeRecordingBuffer(downloaded.buffer, downloaded.contentType);
      raw.bufferTranscript = bufferTranscript ?? null;
      if (bufferTranscript) {
        response.json({ transcript: bufferTranscript, raw: debug ? raw : null });
        return;
      }
    } else {
      raw.download = null;
    }

    // Try AssemblyAI via audio_url path and capture raw responses if debug
    const assemblyKey = process.env.ASSEMBLYAI_API_KEY;
    if (assemblyKey) {
      try {
        const createResp = await fetch('https://api.assemblyai.com/v2/transcript', {
          method: 'POST',
          headers: {
            Authorization: assemblyKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ audio_url: audioUrl })
        });
        const createJson = await createResp.json();
        raw.assembly_create = createJson;

        if (createJson?.id) {
          const transcriptId = createJson.id;
          for (let i = 0; i < 30; i++) {
            const pollResp = await fetch(`https://api.assemblyai.com/v2/transcript/${transcriptId}`, {
              headers: { Authorization: assemblyKey }
            });
            const status = await pollResp.json();
            // capture the first poll for debugging
            if (i === 0) raw.assembly_first_poll = status;
            if (status.status === 'completed') {
              raw.assembly_final = status;
              response.json({ transcript: status.text ?? '', raw: debug ? raw : null });
              return;
            }
            if (status.status === 'failed') {
              raw.assembly_failed = status;
              break;
            }
            await new Promise((res) => setTimeout(res, 1000));
          }
        }
      } catch (err) {
        raw.assembly_error = String(err);
      }
    }

    // Try Deepgram via URL path and capture raw response
    const deepgramKey = process.env.DEEPGRAM_API_KEY;
    if (deepgramKey) {
      try {
        const dgResp = await fetch('https://api.deepgram.com/v1/listen?punctuate=true', {
          method: 'POST',
          headers: {
            Authorization: `Token ${deepgramKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ url: audioUrl })
        });
        const dgJson = await dgResp.json();
        raw.deepgram = dgJson;
        const transcript = dgJson?.results?.channels?.[0]?.alternatives?.[0]?.transcript;
        if (transcript) {
          response.json({ transcript, raw: debug ? raw : null });
          return;
        }
      } catch (err) {
        raw.deepgram_error = String(err);
      }
    }

    // All methods exhausted
    response.json({ transcript: '', raw: debug ? raw : null });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Transcription endpoint failed', err);
    response.status(500).json({ error: 'Transcription failed', detail: String(err) });
  }
});

// Accept raw audio bytes and run transcription+analysis (useful for uploads)
app.post('/api/upload-transcribe', express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '12mb' }), async (req, res) => {
  const callId = String(req.query?.callId ?? `upload-${Date.now()}`);
  const contentType = String(req.headers['content-type'] ?? 'audio/wav');

  try {
    const buffer = Buffer.from(req.body as Buffer);
    const transcript = await transcribeRecordingBuffer(buffer, contentType);
    if (!transcript) {
      res.status(500).json({ error: 'transcription_failed' });
      return;
    }

    const cleaned = sanitizeTranscript(transcript);
    upsertCall(callId, undefined, undefined, { transcript: cleaned });
    const insight = await analyzeTranscript(callId, cleaned);
    res.json({ ok: true, callId, transcript: cleaned, insight });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('upload-transcribe failed', err);
    res.status(500).json({ error: 'upload_transcribe_error', detail: String(err) });
  }
});

// Transcribe a recording URL using optional Twilio credentials passed in the body.
// This is intended for local debugging only.
app.post('/api/transcribe-with-creds', express.json(), async (req, res) => {
  const audioUrl = typeof req.body?.audio_url === 'string' ? req.body.audio_url : undefined;
  const sid = typeof req.body?.twilioAccountSid === 'string' ? req.body.twilioAccountSid : undefined;
  const token = typeof req.body?.twilioAuthToken === 'string' ? req.body.twilioAuthToken : undefined;
  const callId = typeof req.body?.callId === 'string' ? req.body.callId : `tw-${Date.now()}`;

  if (!audioUrl) {
    res.status(400).json({ error: 'audio_url is required' });
    return;
  }

  try {
    let downloaded: { buffer: Buffer; contentType?: string } | null = null;

    if (sid && token) {
      // attempt authenticated download with provided credentials
      try {
        const headers: Record<string, string> = {};
        headers.Authorization = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;
        const resp = await fetch(audioUrl, { headers });
        if (resp.ok) {
          const buffer = Buffer.from(await resp.arrayBuffer());
          downloaded = { buffer, contentType: resp.headers.get('content-type') ?? undefined };
        }
      } catch (err) {
        // continue to fallback
      }
    }

    if (!downloaded) {
      // try server-side unauthenticated download
      downloaded = await fetchTwilioRecording(audioUrl);
    }

    if (downloaded) {
      const transcript = await transcribeRecordingBuffer(downloaded.buffer, downloaded.contentType);
      if (transcript) {
        const cleaned = sanitizeTranscript(transcript);
        upsertCall(callId, audioUrl, undefined, { transcript: cleaned });
        const insight = await analyzeTranscript(callId, cleaned, audioUrl);
        res.json({ ok: true, callId, transcript: cleaned, insight });
        return;
      }
    }

    // fallback to existing remote URL transcription attempts
    const transcript = await getTranscriptForAudio(audioUrl);
    const cleaned = sanitizeTranscript(transcript);
    upsertCall(callId, audioUrl, undefined, { transcript: cleaned });
    const insight = await analyzeTranscript(callId, cleaned, audioUrl);
    res.json({ ok: true, callId, transcript: cleaned, insight });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('transcribe-with-creds failed', err);
    res.status(500).json({ error: 'transcribe_with_creds_failed', detail: String(err) });
  }
});

// LLM analysis endpoint: accepts { transcript, callId }
app.post('/api/analyze-llm', async (request, response) => {
  const transcript = typeof request.body?.transcript === 'string' ? request.body.transcript : undefined;
  const callId = typeof request.body?.callId === 'string' ? request.body.callId : 'manual-call';

  if (!transcript) {
    // eslint-disable-next-line no-console
    console.warn(`Missing transcript for callId ${callId}, returning fallback insight.`);
    response.json({ insight: generateFallbackInsight(callId, ''), raw: null });
    return;
  }

  try {
    const analysis = await analyzeTranscriptWithModel(callId, transcript);
    response.json(analysis);
    return;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Analyze error (falling back to dynamic mock):', err);
    response.json({ insight: generateFallbackInsight(callId, transcript || ''), raw: null });
    return;
  }
});

app.post('/api/webhooks/call-event', (request, response) => {
  const event = request.body as Partial<PipelineEvent>;

  if (!event.callId || !event.event) {
    response.status(400).json({ error: 'callId and event are required' });
    return;
  }

  response.json({
    accepted: true,
    event,
    next: 'Persist transcript, call the LLM analysis service, then sync CRM.'
  });
});

app.post('/api/analyze', (request, response) => {
  const callId = typeof request.body?.callId === 'string' ? request.body.callId : 'manual-call';
  response.json(runPipeline(callId));
});

// CRM update receiver (for local webhook testing)
app.post('/api/crm/update', express.json(), (request, response) => {
  const payload = request.body;
  const callId = payload?.callId ?? payload?.insight?.callId;

  if (callId) {
    const existing = getCall(callId);
    const audioUrl = existing?.audioUrl;
    const insight = existing?.insight;
    upsertCall(callId, audioUrl, insight);
  }

  response.json({ ok: true, received: payload });
});

// Debug: list calls
app.get('/api/calls', async (_req, res) => {
  if (process.env.MONGODB_URI && isMongoConnected()) {
    try {
      const items = await mongoGetAllCalls();
      res.json({ count: items.length, items });
      return;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('mongoGetAllCalls failed, falling back to file store', err);
    }
  }

  const items = getAllCalls();
  res.json({ count: items.length, items });
});

// Debug helper: upsert an embedding for a given callId + transcript.
app.post('/api/debug/upsert', express.json(), async (req, res) => {
  const callId = typeof req.body?.callId === 'string' ? req.body.callId : undefined;
  const transcript = typeof req.body?.transcript === 'string' ? req.body.transcript : '';
  if (!callId) {
    res.status(400).json({ error: 'callId is required' });
    return;
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  const pineKey = process.env.PINECONE_API_KEY;
  const pineIndex = process.env.PINECONE_INDEX;

  let vector: number[] | null = null;

  if (openaiKey) {
    try {
      const embResp = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${openaiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'text-embedding-3-small', input: transcript })
      });
      const embJson = await embResp.json();
      vector = embJson?.data?.[0]?.embedding ?? null;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('OpenAI embeddings failed (will mock):', err);
      vector = null;
    }
  }

  if (!vector) vector = Array.from({ length: 8 }, () => Math.random());

  if (!pineKey || !pineIndex) {
    res.status(400).json({ error: 'PINECONE_API_KEY and PINECONE_INDEX are required in env to upsert' });
    return;
  }

  try {
    const indexUrl = pineIndex.startsWith('http') ? pineIndex : `https://${pineIndex}.svc.pinecone.io`;
    const upsertUrl = indexUrl.endsWith('/') ? `${indexUrl}vectors/upsert` : `${indexUrl}/vectors/upsert`;

    const upsertResp = await fetch(upsertUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Api-Key': pineKey },
      body: JSON.stringify({ vectors: [{ id: callId, values: vector, metadata: { callId } }] })
    });

    const upsertJson = await upsertResp.json();
    res.json({ ok: true, upsert: upsertJson });
    return;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Pinecone upsert failed', err);
    res.status(502).json({ error: 'pinecone upsert failed', detail: String(err) });
    return;
  }
});

// Start HTTP server so WebSocketServer can attach
const server = http.createServer(app);

// Log upgrade requests for debugging WebSocket handshake issues
server.on('upgrade', (req, socket, head) => {
  try {
    // eslint-disable-next-line no-console
    console.log('[upgrade] incoming', { url: req.url, headers: req.headers });
  } catch (e) {
    // ignore
  }
});

// Simple WebSocket server to accept raw audio chunks from the browser (MediaRecorder)
try {
  const wss = new WebSocketServer({ server, path: '/ws/audio' });

  // Map of socket -> { callId, chunks: Buffer[] }
  const socketState = new Map();

  wss.on('connection', (ws: any, req: any) => {
    // eslint-disable-next-line no-console
    console.log('[ws] audio connection');

    const state = { callId: null as string | null, chunks: [] as Buffer[] };
    socketState.set(ws, state);

    ws.on('message', async (msg: any) => {
      // Binary frames are audio chunks; JSON text frames can be control messages
      if (typeof msg === 'string') {
        try {
          const data = JSON.parse(msg);
          if (data?.type === 'init') {
            state.callId = data.callId ? String(data.callId) : `ws-${Date.now()}`;
            // If Deepgram realtime requested and key present, open a realtime bridge
            if (data?.useDeepgram && process.env.DEEPGRAM_API_KEY) {
              try {
                const model = process.env.DEEPGRAM_MODEL ?? 'nova';
                const dgUrl = `wss://api.deepgram.com/v1/listen?punctuate=true&interim_results=true&model=${encodeURIComponent(model)}`;
                const Ws = require('ws');
                const dgWs = new Ws(dgUrl, {
                  headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}` }
                });

                dgWs.on('open', () => {
                  // ready to receive binary audio frames
                });

                dgWs.on('message', (m: any) => {
                  try {
                    const j = JSON.parse(String(m));
                    const transcript = j?.channel?.alternatives?.[0]?.transcript ?? j?.alternatives?.[0]?.transcript ?? j?.transcript ?? null;
                    const isFinal = j?.is_final === true || j?.is_final === 'true' || j?.type === 'FinalTranscript';
                    if (transcript) {
                      // Send interim/final transcript SSE
                      sendSseEvent(state.callId ?? 'all', 'transcript', { callId: state.callId, transcript, interim: !isFinal });

                      // produce a live suggestion (best-effort)
                      void getLLMReply(transcript, 1500).then((reply) => {
                        if (!reply) return;
                        try {
                          sendSseEvent(state.callId ?? 'all', 'suggestion', { callId: state.callId, suggestion: reply });
                        } catch (e) {
                          // ignore
                        }
                      }).catch(() => {});
                    }
                  } catch (err) {
                    // ignore parse errors
                  }
                });

                dgWs.on('error', (e: any) => {
                  // eslint-disable-next-line no-console
                  console.warn('Deepgram WS error', e);
                });

                // store in state for forwarding audio
                // track sequencing metadata for ordered chunk assembly
                (state as any).deepgram = dgWs;
                (state as any).pendingSeq = null;
                (state as any).bufferedChunks = [] as Array<{ seq: number; buf: Buffer }>;
              } catch (err) {
                // eslint-disable-next-line no-console
                console.warn('Failed to create Deepgram WS', err);
              }
            }
          }
          if (data?.type === 'finalize') {
            // concatenate buffers
            // If we stored seq'd chunks, sort them by seq and concat, otherwise fall back to raw chunks
            let buffer: Buffer;
            const seqChunks = (state as any).bufferedChunks as Array<{ seq: number; buf: Buffer }> | undefined;
            if (seqChunks && seqChunks.length > 0) {
              seqChunks.sort((a, b) => a.seq - b.seq);
              buffer = Buffer.concat(seqChunks.map((s) => s.buf));
            } else {
              buffer = Buffer.concat(state.chunks);
            }
            // store a debug file
            writeDebugFile(`${state.callId}-ws-audio`, { size: buffer.length });
            try {
              // attempt to upload raw audio to Cloudinary if configured
              let uploadedUrl: string | undefined = undefined;
              if (process.env.CLOUDINARY_URL) {
                try {
                  const contentType = data?.contentType ?? 'audio/webm';
                  const b64 = buffer.toString('base64');
                  const dataUri = `data:${contentType};base64,${b64}`;
                  const upl = await cloudinary.uploader.upload(dataUri, { resource_type: 'raw' });
                  uploadedUrl = upl?.secure_url ?? upl?.url;
                } catch (err) {
                  // eslint-disable-next-line no-console
                  console.warn('Cloudinary upload failed', err);
                }
              }
              // If realtime Deepgram session exists, close it and use collected transcript
              if ((state as any).deepgram) {
                try { (state as any).deepgram.close(); } catch {}
                const existing = getCall(state.callId ?? '') as CallRecord | null;
                const latest = existing?.transcript ?? '';
                const cid = state.callId ?? `ws-${Date.now()}`;
                const insight = await analyzeTranscript(cid, latest, uploadedUrl ?? undefined);
                upsertCall(cid, uploadedUrl ?? undefined, insight as SalesCallInsight, { transcript: latest });
                try { sendSseEvent(state.callId ?? 'all', 'analysis', { callId: state.callId, insight }); } catch {}
              } else {
                const transcript = await transcribeRecordingBuffer(buffer, data?.contentType ?? 'audio/webm');
                const text = transcript ?? '';
                const cid = state.callId ?? `ws-${Date.now()}`;
                upsertCall(cid, uploadedUrl ?? undefined, undefined, { transcript: text });
                try { sendSseEvent(state.callId ?? 'all', 'transcript', { callId: state.callId, transcript: text }); } catch {}
                const insight = await analyzeTranscript(cid, text, uploadedUrl ?? undefined);
                upsertCall(cid, uploadedUrl ?? undefined, insight as SalesCallInsight, { transcript: text });
                try { sendSseEvent(state.callId ?? 'all', 'analysis', { callId: state.callId, insight }); } catch {}
              }
            } catch (err) {
              // eslint-disable-next-line no-console
              console.warn('WS finalize transcribe failed', err);
            }
            // clear chunks
            state.chunks = [];
            (state as any).bufferedChunks = [];
            (state as any).pendingSeq = null;
          }
        } catch (err) {
          // ignore parse errors
        }
        return;
      }

      // Buffer (binary) -> forward to Deepgram if available, otherwise buffer
      try {
        const buf = Buffer.from(msg as Buffer);
        const dg = (state as any).deepgram;
        const pendingSeq = (state as any).pendingSeq as number | null | undefined;
        if (dg && dg.readyState === dg.OPEN) {
          try {
            dg.send(buf);
          } catch (e) {
            // fallback to buffering with sequence
            if (typeof pendingSeq === 'number') {
              (state as any).bufferedChunks.push({ seq: pendingSeq, buf });
              (state as any).pendingSeq = null;
            } else {
              state.chunks.push(buf);
            }
          }
        } else {
          if (typeof pendingSeq === 'number') {
            (state as any).bufferedChunks.push({ seq: pendingSeq, buf });
            (state as any).pendingSeq = null;
          } else {
            state.chunks.push(buf);
          }
        }
      } catch (err) {
        // ignore
      }
    });

    ws.on('close', () => {
      socketState.delete(ws);
    });
  });
} catch (err) {
  // eslint-disable-next-line no-console
  console.warn('WebSocket server failed to start', err);
}

// Twilio Media Streams proxy: accept Twilio's websocket events and forward audio to Deepgram
try {
  const wssTwilio = new WebSocketServer({ server, path: '/ws/twilio-media' });

  wssTwilio.on('connection', (ws: any, req: any) => {
    // eslint-disable-next-line no-console
    console.log('[ws] twilio-media connection');

    // per-connection state
    const state: any = { callId: null, deepgram: null };

    // helper to create Deepgram WS
    const createDeepgram = () => {
      if (!process.env.DEEPGRAM_API_KEY) return null;
      try {
        const model = process.env.DEEPGRAM_MODEL ?? 'nova';
        const dgUrl = `wss://api.deepgram.com/v1/listen?punctuate=true&interim_results=true&model=${encodeURIComponent(model)}`;
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const Ws = require('ws');
        const dgWs = new Ws(dgUrl, { headers: { Authorization: `Token ${process.env.DEEPGRAM_API_KEY}` } });

        dgWs.on('open', () => {
          // ready
        });

        dgWs.on('message', (m: any) => {
          try {
            const j = JSON.parse(String(m));
            const transcript = j?.channel?.alternatives?.[0]?.transcript ?? j?.alternatives?.[0]?.transcript ?? j?.transcript ?? null;
            const isFinal = j?.is_final === true || j?.is_final === 'true' || j?.type === 'FinalTranscript';
            if (transcript) {
              // send SSE transcript (interim or final)
              try {
                sendSseEvent(state.callId ?? 'all', 'transcript', { callId: state.callId, transcript, interim: !isFinal });
              } catch (e) {
                // ignore
              }

              // produce live suggestion
              void getLLMReply(transcript, 1500).then((reply) => {
                if (!reply) return;
                try {
                  sendSseEvent(state.callId ?? 'all', 'suggestion', { callId: state.callId, suggestion: reply });
                } catch (e) {
                  // ignore
                }
              }).catch(() => {});
            }
          } catch (err) {
            // ignore parse errors
          }
        });

        dgWs.on('error', (e: any) => {
          // eslint-disable-next-line no-console
          console.warn('Deepgram WS error (twilio)', e);
        });

        return dgWs;
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn('Failed to create Deepgram WS (twilio)', err);
        return null;
      }
    };

    ws.on('message', (msg: any) => {
      try {
        // Twilio sends JSON text frames for control and media frames as JSON too
        if (typeof msg === 'string') {
          const data = JSON.parse(msg);
          // Twilio Media Streams event types: 'start', 'media', 'stop', etc.
          if (data?.event === 'start') {
            // example: data.start: { sample_rate: 8000, callSid: 'CAxxx' }
            state.callId = data?.start?.callSid ?? data?.start?.call_sid ?? data?.start?.CallSid ?? `twilio-${Date.now()}`;
            // open Deepgram if available
            if (process.env.DEEPGRAM_API_KEY) {
              state.deepgram = createDeepgram();
            }
            return;
          }

          if (data?.event === 'media' && data?.media?.payload) {
            // payload is base64 audio string
            try {
              const buf = Buffer.from(data.media.payload, 'base64');
              if (state.deepgram && state.deepgram.readyState === state.deepgram.OPEN) {
                try { state.deepgram.send(buf); } catch (e) { /* ignore */ }
              } else if (state.deepgram) {
                // might not be open yet; still attempt to send
                try { state.deepgram.send(buf); } catch (e) { /* ignore */ }
              }
            } catch (err) {
              // ignore decode errors
            }
            return;
          }

          if (data?.event === 'stop' || data?.event === 'disconnect') {
            // close deepgram and finalize
            try {
              if (state.deepgram) {
                try { state.deepgram.close(); } catch (e) {}
                state.deepgram = null;
              }
            } catch (err) {
              // ignore
            }
            return;
          }
        }
      } catch (err) {
        // ignore
      }
    });

    ws.on('close', () => {
      try {
        if (state.deepgram) {
          try { state.deepgram.close(); } catch (e) {}
        }
      } catch (err) {
        // ignore
      }
    });
  });
} catch (err) {
  // eslint-disable-next-line no-console
  console.warn('Twilio Media WebSocket server failed to start', err);
}

server.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`API listening on port ${port}`);
});

