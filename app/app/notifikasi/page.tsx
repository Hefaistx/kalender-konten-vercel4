'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { USER_NAMES } from '@/lib/pic-utils';
import { fmtWib } from '@/lib/sla';
import { useClockRefresh } from '@/lib/use-clock-refresh';

type Notif = { id: string; level: 'info' | 'warning' | 'danger'; title: string; detail: string; konten_id: number };

const LEVEL: Record<Notif['level'], { cls: string; dot: string; label: string }> = {
  danger: { cls: 'bg-red-50 border-red-200', dot: 'bg-red-500', label: 'Terlambat' },
  warning: { cls: 'bg-amber-50 border-amber-200', dot: 'bg-amber-500', label: 'Pengingat' },
  info: { cls: 'bg-white border-slate-200', dot: 'bg-blue-500', label: 'Info' },
};

export default function NotifikasiPage() {
  const [userId, setUserId] = useState('');
  const [items, setItems] = useState<Notif[]>([]);
  const [now, setNow] = useState('');
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const uid = localStorage.getItem('active_user_id') ?? '';
    setUserId(uid);
    const [n, c] = await Promise.all([
      uid ? fetch(`/api/sla/notifications?user_id=${uid}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : [])) : Promise.resolve([]),
      fetch('/api/sim-clock', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)),
    ]);
    setItems(Array.isArray(n) ? n : []);
    if (c) setNow(c.now);
    setLoaded(true);
  }, []);

  useEffect(() => { load(); }, [load]);
  useClockRefresh(load);
  useEffect(() => {
    window.addEventListener('user-changed', load);
    return () => window.removeEventListener('user-changed', load);
  }, [load]);

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Notifikasi</h1>
        <p className="text-sm text-slate-400 mt-0.5">
          {userId ? <>Untuk <strong>{USER_NAMES[userId]}</strong>, per waktu simulasi {now ? fmtWib(now) : '...'}.</> : 'Pilih user di sidebar kiri.'}
          {' '}Notifikasi hanya tampil di web dan dihitung dari kondisi konten saat ini.
        </p>
      </div>
      {loaded && userId && items.length === 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-8 text-center text-slate-400 text-sm">Tidak ada notifikasi.</div>
      )}
      <div className="space-y-2.5">
        {items.map(n => (
          <Link key={n.id} href={`/konten/${n.konten_id}`} className={`block rounded-xl border p-4 transition-shadow hover:shadow-sm ${LEVEL[n.level].cls}`}>
            <div className="flex items-start gap-3">
              <span className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${LEVEL[n.level].dot}`} />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800">{n.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">{n.detail}</p>
              </div>
              <span className="ml-auto text-[11px] font-semibold text-slate-400 shrink-0">{LEVEL[n.level].label}</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
