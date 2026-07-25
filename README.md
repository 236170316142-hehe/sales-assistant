# Sales Assistant — AI Sales Call Intelligence Platform

An end-to-end AI-powered platform for recording, transcribing, summarizing, scoring, and syncing sales conversations in real-time.

## Features

- **Real-time Call Recording** via Twilio Voice SDK and Daily.co WebRTC integration
- **Speech-to-Text Transcription** powered by Deepgram and AssemblyAI with high accuracy
- **AI Call Analysis & Scoring** using LLM-powered insights extraction and performance evaluation
- **Interactive Insights Dashboard** with Recharts visualizations and Framer Motion animations
- **PDF Export** for downloadable call reports via jsPDF
- **Twilio Webhook Integration** for automated call event processing
- **MongoDB-backed Storage** for call metadata, transcripts, and scoring results
- **Cloudinary Media Storage** for call recordings and artifacts
- **Zod Schema Validation** across shared TypeScript packages
- **Demo Mode** with mock data for testing without API keys

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 15, React 19, Tailwind CSS 4, Framer Motion, Recharts |
| Backend API | Node.js, Express, TypeScript, Twilio, Mongoose |
| Real-time | WebRTC (Daily.co), WebSocket |
| Database | MongoDB |
| Storage | Cloudinary |
| Validation | Zod |
| Hosting | Vercel (frontend), Render (backend) |

## Project Structure

```
sales_assistant/
├── apps/
│   ├── web/                  # Next.js 15 frontend dashboard
│   │   ├── app/              # Next.js App Router pages
│   │   ├── public/           # Static assets
│   │   └── package.json
│   └── api/                  # Express.js backend
│       ├── src/              # Server source code
│       │   ├── routes/       # API route handlers
│       │   ├── services/     # Business logic
│       │   └── middleware/   # Express middleware
│       └── package.json
├── packages/
│   └── shared/               # Shared TypeScript types and utilities
├── scripts/                  # Utility scripts
├── design/                   # Design documentation
├── package.json              # Root monorepo config (npm workspaces)
├── render.yaml               # Render deployment blueprint
└── vercel.json               # Vercel deployment config
```

## Quick Start

### Prerequisites
- Node.js 20+
- MongoDB instance (local or Atlas)
- Twilio account (for calling features)

### 1) Install Dependencies
```bash
npm install
```

### 2) Configure Environment
```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
# Edit .env files with your API keys
```

### 3) Start Development
```bash
npm run dev
```
- **Web Dashboard:** http://localhost:3000
- **API Server:** http://localhost:4000

## Deployment

### Frontend (Vercel)
```bash
cd apps/web
vercel --prod
```

### Backend (Render)
The `render.yaml` blueprint auto-configures the Render deployment:
```bash
# Push to GitHub and connect to Render
```

### Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `TWILIO_ACCOUNT_SID` | Twilio account SID | Yes |
| `TWILIO_AUTH_TOKEN` | Twilio auth token | Yes |
| `TWILIO_API_KEY` | Twilio API key | Yes |
| `TWILIO_API_SECRET` | Twilio API secret | Yes |
| `TWILIO_TWIML_APP_SID` | Twilio TwiML app SID | Yes |
| `TWILIO_PHONE_NUMBER` | Twilio phone number | Yes |
| `DEEPGRAM_API_KEY` | Deepgram API key | Yes |
| `ASSEMBLYAI_API_KEY` | AssemblyAI API key | Optional |
| `OPENAI_API_KEY` | OpenAI API key | Yes |
| `MONGODB_URI` | MongoDB connection string | Yes |
| `PINECONE_API_KEY` | Pinecone API key | Optional |
| `CLOUDINARY_URL` | Cloudinary connection URL | Yes |
| `CORS_ORIGIN` | Allowed CORS origin | Yes |
| `CALL_PROXY_SECRET` | Random secret for call proxy | Yes |
| `PUBLIC_BASE_URL` | Public webhook URL | Yes |
