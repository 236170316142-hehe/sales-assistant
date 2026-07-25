"use client";

import { useState, useEffect } from 'react';

export default function LiveControls({ onEnd }: { onEnd?: () => void }) {
  const [muted, setMuted] = useState(false);
  const [cam, setCam] = useState(true);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    let t: number | undefined;
    if (recording) {
      t = setInterval(() => setSeconds((s) => s + 1), 1000) as unknown as number;
    } else {
      setSeconds(0);
    }
    return () => clearInterval(t);
  }, [recording]);

  const fmt = (s: number) => {
    const mm = Math.floor(s / 60).toString().padStart(2, '0');
    const ss = (s % 60).toString().padStart(2, '0');
    return `${mm}:${ss}`;
  };

  return (
    <div className="mt-3 flex items-center gap-2 w-full">
      <button
        onClick={() => setRecording((r) => !r)}
        className={`btn-xs rounded-md ${recording ? 'bg-red-600 text-white' : 'bg-emerald-600 text-white'}`}
      >
        {recording ? 'Recording' : 'Record'}
      </button>

      <button onClick={() => setMuted((m) => !m)} className="btn-secondary btn-xs">
        {muted ? 'Unmute' : 'Mute'}
      </button>

      <button onClick={() => setCam((c) => !c)} className="btn-secondary btn-xs">
        {cam ? 'Cam' : 'Cam Off'}
      </button>

      <div className="ml-auto text-sm text-gray-300">{fmt(seconds)}</div>

      <button onClick={() => { setRecording(false); onEnd?.(); }} className="btn-secondary btn-xs">
        End
      </button>
    </div>
  );
}
