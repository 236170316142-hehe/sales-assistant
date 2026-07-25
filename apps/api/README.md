# Sales Assistant API

Local API for the Sales Assistant platform. This service exposes endpoints for demo data, transcription, and LLM analysis.

Setup

1. Copy the example env file and fill in your keys (do not commit this file):

```bash
cp .env.example .env
# then edit .env to add your real API keys
```

2. Install dependencies (from the repo root):

```bash
npm install
```

3. Build and run the API (from the repo root):

```bash
npm run build --workspace @sales-assistant/api
npm run start --workspace @sales-assistant/api
```

If you want live development instead of the compiled server, use:

```bash
npm run dev --workspace @sales-assistant/api
```

Available endpoints

- `GET /health` — health check
- `GET /api/demo/call` — demo call insight
- `POST /api/transcribe` — body `{ audio_url: string }`. Uses `ASSEMBLYAI_API_KEY` if present; otherwise returns demo text.
- `POST /api/analyze-llm` — body `{ transcript: string, callId?: string }`. Uses `OPENAI_API_KEY` if present; otherwise returns demo insight.
- `POST /api/twilio/calls` — body `{ to: string }`. Starts an outbound call through Twilio using `TWILIO_PHONE_NUMBER` as the caller ID.

Notes

- Keep API keys in a local `.env` file and never commit them.
- The API returns demo insight when provider keys are missing, so the dashboard can still render without live calls.
- The `/api/calls` debug route only shows data after a webhook or local test request has been sent.

Webhooks

- `GET /api/twilio/voice` — returns TwiML for the outbound call; it records the call and sends the recording callback to `/api/webhooks/twilio`.
- `POST /api/webhooks/twilio` — Twilio recording webhook (form-encoded). Accepts `RecordingUrl` and `CallSid`. The server accepts the webhook, stores the call in-memory for demo/testing, and asynchronously runs transcription + analysis.
- `POST /api/crm/update` — receives CRM-forward payloads (local testing). In production this should forward to your CRM (HubSpot, Salesforce) using their APIs.

Embeddings / Pinecone

- If `OPENAI_API_KEY`, `PINECONE_API_KEY`, and `PINECONE_INDEX` are configured, the analysis flow will attempt to create embeddings (OpenAI embeddings API) and upsert them to Pinecone.
- `PINECONE_INDEX` may be either an index name or a full index base URL. When testing locally without keys, the system will skip upsert and continue to return demo insights.

Debug endpoints

- `GET /api/calls` — list in-memory calls and analysis results (local dev only).

Security note

- You posted API keys in chat. Remove any secrets you put into public/shared locations immediately and rotate those keys — treat them as compromised. Instead, store keys in a local untracked `.env` file and never commit them.
