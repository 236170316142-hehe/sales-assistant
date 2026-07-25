import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });

const key = process.env.DEEPGRAM_API_KEY;
if (!key) {
  console.error('DEEPGRAM_API_KEY not set in .env');
  process.exit(1);
}

const audioUrl = process.argv[2] || 'https://www2.cs.uic.edu/~i101/SoundFiles/StarWars3.wav';
const mode = process.argv[3] || 'url'; // 'url' or 'bytes'
const model = process.env.DEEPGRAM_MODEL ?? 'nova';
const url = `https://api.deepgram.com/v1/listen?punctuate=true&interim_results=false&model=${encodeURIComponent(model)}`;

(async () => {
  try {
    let resp;
    if (mode === 'bytes') {
      // download audio and send bytes
      const dl = await fetch(audioUrl);
      if (!dl.ok) throw new Error(`download failed ${dl.status}`);
      const ct = dl.headers.get('content-type') || 'audio/wav';
      const ab = await dl.arrayBuffer();
      resp = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Token ${key}`, 'Content-Type': ct },
        body: new Uint8Array(ab)
      });
    } else {
      resp = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: audioUrl })
      });
    }

    console.log('status', resp.status);
    const text = await resp.text();
    try {
      const json = JSON.parse(text);
      const transcript = json?.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? json?.transcript ?? null;
      console.log('transcript', transcript ?? '<none>');
      console.log('raw snippet', JSON.stringify(json?.results?.channels?.[0]?.alternatives?.[0] ?? json, null, 2).slice(0, 2000));
    } catch (err) {
      console.log('raw-text', text.slice(0, 2000));
    }
  } catch (err) {
    console.error('request failed', String(err));
    process.exit(2);
  }
})();
