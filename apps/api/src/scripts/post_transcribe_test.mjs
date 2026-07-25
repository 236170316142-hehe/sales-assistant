async function main() {
  try {
    const resp = await fetch('http://localhost:4000/api/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audio_url: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3', debug: true })
    });
    const txt = await resp.text();
    console.log('status', resp.status);
    console.log(txt.slice ? txt.slice(0, 2000) : txt);
  } catch (err) {
    console.error('error', String(err));
    process.exit(1);
  }
}

void main();
