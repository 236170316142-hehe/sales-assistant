import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { initMongo, mongoUpsertCall } from '../db/mongo.js';

dotenv.config();

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is not set in .env');
    process.exit(1);
  }

  await initMongo(uri);

  const dataDir = process.env.DATA_DIR ?? 'data';
  const callsFile = path.join(dataDir, 'calls.json');
  if (!fs.existsSync(callsFile)) {
    console.error('No calls.json file found at', callsFile);
    process.exit(1);
  }

  const raw = fs.readFileSync(callsFile, 'utf-8');
  const rows = JSON.parse(raw || '[]');
  if (!Array.isArray(rows)) {
    console.error('calls.json not an array');
    process.exit(1);
  }

  console.log(`Importing ${rows.length} rows into MongoDB...`);
  for (const r of rows) {
    try {
      await mongoUpsertCall(r.callId ?? `call-${Date.now()}`, r.audioUrl, r.insight ?? undefined, { transcript: r.transcript, transcriptTurns: r.transcriptTurns });
    } catch (err) {
      console.warn('Failed to import row', r.callId, err);
    }
  }

  console.log('Migration complete');
  process.exit(0);
}

void main();
