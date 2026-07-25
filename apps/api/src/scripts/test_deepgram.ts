import dotenv from 'dotenv';

dotenv.config();

async function main() {
  const key = process.env.DEEPGRAM_API_KEY;
  if (!key) {
    console.error('DEEPGRAM_API_KEY not set');
    process.exit(1);
  }

  const audioUrl = process.argv[2] || 'https://www2.cs.uic.edu/~i101/SoundFiles/StarWars3.wav';
  const model = process.env.DEEPGRAM_MODEL ?? 'nova';
  const url = `https://api.deepgram.com/v1/listen?punctuate=true&interim_results=false&model=${encodeURIComponent(model)}`;

  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: audioUrl })
    });

    console.log('status', resp.status);
    const text = await resp.text();
    try {
      const json = JSON.parse(text);
      const transcript = json?.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? json?.transcript ?? null;
      console.log('transcript', transcript ?? '<none>');
      // print minimal raw
      console.log('raw', JSON.stringify(json?.results?.channels?.[0]?.alternatives?.[0] ?? json, null, 2));
    } catch (err) {
      console.log('raw-text', text.slice(0, 1000));
    }
  } catch (err) {
    console.error('request failed', String(err));
    process.exit(2);
  }
}

void main();
