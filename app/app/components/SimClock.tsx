'use client';

import { useCallback, useEffect, useState } from 'react';
import { fmtWib, wibDateStr, wibHHmm } from '@/lib/sla';

type Clock = { now: string; frozen: boolean };

const STEPS: { label: string; minutes: number }[] = [
  { label: '+5m', minutes: 5 },
  { label: '+15m', minutes: 15 },
  { label: '+1j', minutes: 60 },
  { label: '+1h', minutes: 60 * 24 },
];

/** Jam simulasi (WIB). Semua perhitungan SLA memakai waktu ini, supaya skenario tepat waktu/molor/revisi bisa didemokan. */
export default function SimClock() {
  const [clock, setClock] = useState<Clock | null>(null);
  const [editing, setEditing] = useState(false);
  const [tanggal, setTanggal] = useState('');
  const [jam, setJam] = useState('');
  const [freeze, setFreeze] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/sim-clock', { cache: 'no-store' });
      if (res.ok) setClock(await res.json());
    } catch {
      /* abaikan */
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    window.addEventListener('clock-changed', load);
    return () => {
      clearInterval(t);
      window.removeEventListener('clock-changed', load);
    };
  }, [load]);

  async function send(body: object) {
    setError('');
    const res = await fetch('/api/sim-clock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) { setError(data.error ?? 'Gagal mengubah waktu'); return false; }
    setClock(data);
    window.dispatchEvent(new Event('clock-changed'));
    return true;
  }

  function openEdit() {
    const now = clock ? new Date(clock.now) : new Date();
    setTanggal(wibDateStr(now));
    setJam(wibHHmm(now));
    setFreeze(true);
    setEditing(true);
  }

  async function applyEdit() {
    if (await send({ action: 'set', tanggal, jam, freeze })) setEditing(false);
  }

  return (
    <div className="border-t border-slate-100 px-4 pt-4 pb-3">
      <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Jam Simulasi (WIB)</p>
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
        <p className="text-sm font-bold text-amber-900 tabular-nums">{clock ? fmtWib(clock.now) : '...'}</p>
        <p className="text-[11px] text-amber-700 mt-0.5">{clock?.frozen ? 'Dibekukan, bergeser lewat tombol' : 'Berjalan mengikuti waktu nyata'}</p>
        <div className="flex flex-wrap gap-1 mt-2">
          {STEPS.map(s => (
            <button
              key={s.label}
              onClick={() => send({ action: 'advance', minutes: s.minutes })}
              className="px-2 py-1 text-[11px] font-semibold rounded-md bg-white border border-amber-200 text-amber-800 hover:bg-amber-100 cursor-pointer transition-colors"
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex gap-3 mt-2">
          <button onClick={openEdit} className="text-[11px] font-semibold text-amber-800 hover:underline cursor-pointer">Atur waktu</button>
          <button onClick={() => send({ action: 'reset' })} className="text-[11px] font-semibold text-amber-800 hover:underline cursor-pointer">Waktu nyata</button>
        </div>
      </div>

      {editing && (
        <div className="mt-2 rounded-xl border border-slate-200 bg-white p-3 space-y-2">
          <input type="date" value={tanggal} onChange={e => setTanggal(e.target.value)}
            className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs" />
          <input type="time" value={jam} onChange={e => setJam(e.target.value)}
            className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-xs" />
          <label className="flex items-center gap-1.5 text-xs text-slate-600">
            <input type="checkbox" checked={freeze} onChange={e => setFreeze(e.target.checked)} />
            Bekukan waktu
          </label>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button onClick={applyEdit} className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">Terapkan</button>
            <button onClick={() => setEditing(false)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer">Batal</button>
          </div>
        </div>
      )}
    </div>
  );
}
