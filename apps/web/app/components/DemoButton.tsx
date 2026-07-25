"use client";
import { useState } from 'react';
import styles from '../page.module.css';

export default function DemoButton() {
  const [busy, setBusy] = useState(false);

  async function sendDemo() {
    try {
      setBusy(true);
      const params = new URLSearchParams();
      params.append('RecordingUrl', 'https://www2.cs.uic.edu/~i101/SoundFiles/StarWars3.wav');
      params.append('CallSid', `DEMO-${Date.now()}`);

      const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
      await fetch(`${apiBase}/api/webhooks/twilio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString()
      });

      // refresh to show new call
      window.location.reload();
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error('Demo webhook failed', err);
      setBusy(false);
    }
  }

  return (
    <button type="button" onClick={sendDemo} disabled={busy} className={styles.demoButton}>
      {busy ? 'Sending…' : 'Send demo webhook'}
    </button>
  );
}
