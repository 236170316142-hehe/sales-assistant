"use client";

import { useState } from 'react';
import styles from '../page.module.css';

export default function TranscribeByUrl() {
  const [url, setUrl] = useState('');
  const [sid, setSid] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage('');

    try {
      const resp = await fetch('/api/transcribe-with-creds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio_url: url, twilioAccountSid: sid || undefined, twilioAuthToken: token || undefined })
      });
      const json = await resp.json();
      if (!resp.ok) setMessage(json?.error ?? 'Transcription failed');
      else setMessage(`OK: call ${json.callId}. Transcript length ${String(json.transcript?.length ?? 0)}`);
    } catch (err) {
      setMessage('Network or server error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={styles.callForm} style={{ marginTop: 12 }}>
      <label className={styles.callInputGroup}>
        <span>Recording URL</span>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://api.twilio.com/…/Recordings/RE…" />
      </label>
      <label className={styles.callInputGroup}>
        <span>Twilio SID (optional)</span>
        <input value={sid} onChange={(e) => setSid(e.target.value)} placeholder="AC..." />
      </label>
      <label className={styles.callInputGroup}>
        <span>Twilio Auth Token (optional)</span>
        <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="auth token" />
      </label>
      <button type="submit" disabled={busy || !url.trim()} className={styles.callButton}>{busy ? 'Transcribing…' : 'Transcribe URL'}</button>
      {message ? <p className={styles.callStatus}>{message}</p> : null}
    </form>
  );
}
