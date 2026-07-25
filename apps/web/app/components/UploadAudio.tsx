"use client";

import { useState } from 'react';
import styles from '../page.module.css';

export default function UploadAudio() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setMessage('');

    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('callId', `upload-${Date.now()}`);

      const resp = await fetch('/api/upload-transcribe', { method: 'POST', body: fd });
      const json = await resp.json();
      if (!resp.ok) {
        setMessage(json?.error ?? 'Upload failed');
      } else {
        setMessage(`Transcript created for call ${json.callId}`);
      }
    } catch (err) {
      setMessage('Network or server error');
    } finally {
      setBusy(false);
      setFile(null);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={styles.callForm} style={{ marginTop: 12 }}>
      <label className={styles.callInputGroup}>
        <span>Upload recording (wav/mp3)</span>
        <input type="file" accept="audio/*" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      <button type="submit" disabled={busy || !file} className={styles.callButton}>{busy ? 'Uploading…' : 'Upload & Transcribe'}</button>
      {message ? <p className={styles.callStatus}>{message}</p> : null}
    </form>
  );
}
