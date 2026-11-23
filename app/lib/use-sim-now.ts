'use client';

import { useState, useSyncExternalStore } from 'react';
import { simNowMs, type ClockBase } from '@/lib/sim-now';

// Satu store untuk seluruh halaman: satu interval 1 detik dan satu fetch jam per perubahan.
// Jam berjalan berdetak tiap detik, jam beku diam, dan berpindah saat event 'clock-changed'.

let base: ClockBase | null = null;
let current: number | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function recompute() {
  const next = base ? simNowMs(base, Date.now()) : null;
  if (next !== current) {
    current = next;
    listeners.forEach(l => l());
  }
}

async function sync() {
  try {
    const res = await fetch('/api/sim-clock', { cache: 'no-store' });
    if (!res.ok) return;
    const c = (await res.json()) as { now: string; frozen: boolean };
    base = { simMs: new Date(c.now).getTime(), frozen: !!c.frozen, syncedRealMs: Date.now() };
    recompute();
  } catch {
    /* abaikan, coba lagi saat clock-changed */
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (listeners.size === 1) {
    sync();
    timer = setInterval(recompute, 1000);
    window.addEventListener('clock-changed', sync);
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0) {
      if (timer) clearInterval(timer);
      timer = null;
      window.removeEventListener('clock-changed', sync);
    }
  };
}

/** Waktu simulasi sekarang (ms), `null` sampai jam pertama kali dimuat. */
export function useSimNow(): number | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}

/** Seperti useSimNow, tetapi selalu berupa angka: memakai waktu nyata saat render pertama sampai jam simulasi termuat. */
export function useSimNowOr(): number {
  const [boot] = useState(() => Date.now());
  return useSimNow() ?? boot;
}
