import mongoose from 'mongoose';
import { type SalesCallInsight } from '@sales-assistant/shared';

let connected = false;

const CallSchema = new mongoose.Schema({
  callId: { type: String, required: true, unique: true },
  audioUrl: String,
  transcript: String,
  transcriptTurns: Array,
  insight: Object,
  createdAt: { type: Number }
});

const CallModel = mongoose.models.Call || mongoose.model('Call', CallSchema);

export async function initMongo(uri: string) {
  if (connected) return;
  await mongoose.connect(uri, { dbName: process.env.MONGODB_DB ?? undefined });
  connected = true;
}

export function isMongoConnected() {
  return connected;
}

export async function mongoUpsertCall(callId: string, audioUrl?: string, insight?: SalesCallInsight, patch: any = {}) {
  const now = Date.now();
  const update: any = { $set: { callId, createdAt: now, ...(audioUrl ? { audioUrl } : {}), ...(insight ? { insight } : {}) }, $setOnInsert: {} };
  if (patch?.transcript) update.$set.transcript = patch.transcript;
  if (patch?.transcriptTurns) update.$set.transcriptTurns = patch.transcriptTurns;

  await CallModel.findOneAndUpdate({ callId }, update, { upsert: true, new: true }).exec();
}

export async function mongoGetAllCalls() {
  const rows = await CallModel.find().sort({ createdAt: -1 }).lean().exec();
  return rows.map((r: any) => ({ callId: r.callId, audioUrl: r.audioUrl, insight: r.insight, transcript: r.transcript, transcriptTurns: r.transcriptTurns, createdAt: r.createdAt }));
}

export async function mongoGetCall(callId: string) {
  const r = await CallModel.findOne({ callId }).lean().exec();
  return r ?? null;
}
