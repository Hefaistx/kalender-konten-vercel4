'use client';

import { useEffect, useRef } from 'react';

/** Panggil `reload` setiap jam simulasi berubah. */
export function useClockRefresh(reload: () => void) {
  const ref = useRef(reload);
  useEffect(() => {
    ref.current = reload;
  });
  useEffect(() => {
    const handler = () => ref.current();
    window.addEventListener('clock-changed', handler);
    return () => window.removeEventListener('clock-changed', handler);
  }, []);
}
