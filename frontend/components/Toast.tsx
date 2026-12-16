'use client';

import { useEffect, useRef } from 'react';

/** A short message that floats above the content and goes away after 4 seconds. */
export default function Toast({ message, kind = 'ok', onDone }: { message: string; kind?: 'ok' | 'warn' | 'error'; onDone: () => void }) {
  // Keep the latest callback without restarting the timer on every parent render.
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const t = setTimeout(() => done.current(), 4000);
    return () => clearTimeout(t);
  }, [message]);
  return (
    <div className={`toast ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {message}
    </div>
  );
}
