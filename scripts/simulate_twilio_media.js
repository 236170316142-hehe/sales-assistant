(async () => {
  try {
    const path = require('path');
    process.chdir(path.resolve(__dirname, '..', 'apps', 'api'));
    const WebSocket = require('ws');
    // Use the browser audio WS endpoint which supports an 'init' control message
    const url = 'ws://127.0.0.1:4000/ws/audio';
    const ws = new WebSocket(url, {
      perMessageDeflate: false,
      headers: { Origin: 'https://overview-holidays-acdbentity-threatened.trycloudflare.com' }
    });

    ws.on('open', () => {
      console.log('[sim] connected to', url);
      // send init control message expected by /ws/audio so server opens Deepgram WS
      const init = { type: 'init', callId: 'tw-sim-' + Date.now(), useDeepgram: true };
      ws.send(JSON.stringify(init));

      // prepare a small silent PCM16 buffer (160 samples ~20ms at 8kHz)
      const samples = 160;
      const buf = Buffer.alloc(samples * 2); // 16-bit PCM
      const b64 = buf.toString('base64');

      // send several media frames
      let sent = 0;
      const iv = setInterval(() => {
        const media = { event: 'media', media: { payload: b64 } };
        ws.send(JSON.stringify(media));
        sent += 1;
        console.log('[sim] sent media', sent);
        if (sent >= 10) {
          clearInterval(iv);
          ws.send(JSON.stringify({ event: 'stop' }));
          console.log('[sim] sent stop');
          setTimeout(() => ws.close(), 500);
        }
      }, 200);
    });

    ws.on('message', (m) => {
      console.log('[sim] recv', String(m).slice(0, 200));
    });

    ws.on('close', () => console.log('[sim] closed'));
    ws.on('error', (e) => console.error('[sim] error', e));
  } catch (err) {
    console.error(err);
  }
})();
