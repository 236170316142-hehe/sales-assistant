"use client";

import { useEffect, useState } from 'react';
import styles from '../page.module.css';

type Props = {
  onCallStarted?: (callSid: string) => void;
};

export default function MakeCallForm({ onCallStarted }: Props) {
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <div className={styles.callForm} suppressHydrationWarning />;
  }

  async function startCall(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');

    try {
      const response = await fetch('/api/make-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to })
      });

      const payload = (await response.json()) as { ok?: boolean; callSid?: string; error?: string; detail?: string };

      if (!response.ok) {
        setMessage(payload.detail ?? payload.error ?? 'Call could not be started');
        return;
      }

      if (payload.callSid) {
        onCallStarted?.(payload.callSid);
      }

      setMessage(`Call started: ${payload.callSid ?? 'queued'}`);
      setTo('');
    } catch {
      setMessage('Network error while starting the call');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={startCall} className={styles.callForm}>
      <label className={styles.callInputGroup}>
        <span>Phone number</span>
        <input
          value={to}
          onChange={(event) => setTo(event.target.value)}
          placeholder="+15551234567"
          inputMode="tel"
          autoComplete="tel"
          className={styles.callInput}
        />
      </label>
      <button type="submit" disabled={busy || !to.trim()} className={styles.callButton}>
        {busy ? 'Calling…' : 'Make call'}
      </button>
      {message ? <p className={styles.callStatus}>{message}</p> : null}
    </form>
  );
}