'use client';

import { useEffect, useState } from 'react';

const EVENT = 'app-toast';

export function toast(message: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: message }));
}

export default function Toast() {
  const [message, setMessage] = useState('');

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const show = (e: Event) => {
      setMessage((e as CustomEvent<string>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setMessage(''), 4000);
    };
    window.addEventListener(EVENT, show);
    return () => { window.removeEventListener(EVENT, show); clearTimeout(timer); };
  }, []);

  if (!message) return null;
  return (
    <div role="status" className="fixed top-4 right-4 z-[60] max-w-sm flex items-start gap-2 bg-white border border-emerald-300 rounded-xl shadow-lg px-4 py-3">
      <span className="text-emerald-600 font-bold">✓</span>
      <p className="text-sm text-slate-700">{message}</p>
    </div>
  );
}
