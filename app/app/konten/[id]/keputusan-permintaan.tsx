'use client';

import { useCallback, useEffect, useState } from 'react';
import { fmtSisaProduksi } from '@/lib/pause';
import { fmtWib } from '@/lib/sla';
import { useClockRefresh } from '@/lib/use-clock-refresh';
import { useDialog } from '../../components/useDialog';
import { RequestTypeBadge, type PauseRequestItem, type RescheduleRequestItem } from '../../tugas/request-types';

type Jenis = 'pause' | 'reschedule';

const TEKS: Record<Jenis, { nama: string; dampakTolak: string }> = {
  pause: { nama: 'Pause', dampakTolak: 'Konten tetap berjalan dan waktu produksi tidak dibekukan.' },
  reschedule: { nama: 'Reschedule', dampakTolak: 'Jam Tayang kedua konten tidak berubah.' },
};

/**
 * Keputusan permintaan Pause atau Reschedule di detail konten, diletakkan seperti tombol approval konten biasa.
 * Hanya dirender untuk approver yang berwenang (lihat lib/konten-aksi.ts); server tetap memeriksa ulang.
 */
export default function KeputusanPermintaan({
  jenis, permintaanId, userId, onDone,
}: { jenis: Jenis; permintaanId: number; userId: string; onDone: () => void }) {
  const [data, setData] = useState<PauseRequestItem | RescheduleRequestItem | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { dialog, isian } = useDialog();

  const muat = useCallback(() => {
    fetch(`/api/${jenis}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((list: (PauseRequestItem | RescheduleRequestItem)[]) => setData(list.find(x => x.id === permintaanId) ?? null))
      .catch(err => console.error(`Detail ${jenis} gagal dimuat:`, err));
  }, [jenis, permintaanId]);

  useEffect(muat, [muat]);
  useClockRefresh(muat); // sisa waktu produksi mengikuti jam simulasi

  async function putuskan(action: 'approve' | 'reject') {
    let alasan = '';
    if (action === 'reject') {
      const isi = await isian({ judul: `Tolak ${TEKS[jenis].nama}`, pesan: TEKS[jenis].dampakTolak, label: 'Alasan menolak (opsional)', tombol: 'Tolak', bahaya: true });
      if (isi === null) return; // ditutup = batal menolak
      alasan = isi;
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`/api/${jenis}/${permintaanId}/keputusan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, alasan, user_id: userId }),
      });
      if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? 'Gagal menyimpan keputusan'); return; }
      window.dispatchEvent(new Event('konten-changed'));
      onDone();
    } catch {
      setError('Gagal menyimpan keputusan. Periksa koneksi lalu coba lagi.');
    } finally {
      setLoading(false);
    }
  }

  const pause = jenis === 'pause' ? (data as PauseRequestItem | null) : null;
  const resched = jenis === 'reschedule' ? (data as RescheduleRequestItem | null) : null;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3 print:hidden">
      {dialog}
      <div className="flex items-center gap-2">
        <RequestTypeBadge type={jenis} />
        <h2 className="text-sm font-semibold text-slate-800">Permintaan {TEKS[jenis].nama} menunggu keputusan Anda</h2>
      </div>

      {pause && (
        <dl className="grid sm:grid-cols-3 gap-3 text-sm">
          <div><dt className="text-xs text-slate-400">Diajukan oleh</dt><dd className="text-slate-700">{pause.pic_nama ?? '-'}</dd></div>
          <div><dt className="text-xs text-slate-400">Sisa waktu produksi</dt><dd className="text-slate-700">{pause.sisa_menit_saat_ini === null ? '-' : fmtSisaProduksi(pause.sisa_menit_saat_ini)}</dd></div>
          <div><dt className="text-xs text-slate-400">Alasan</dt><dd className="text-slate-700">{pause.alasan}</dd></div>
        </dl>
      )}

      {resched && (
        <div className="space-y-2 text-sm">
          <p className="text-slate-700">
            <span className="block text-xs text-slate-400">Diajukan {resched.requester_nama ?? '-'}</span>
            Alasan: {resched.alasan}
          </p>
          {[resched.konten_a, resched.konten_b].map(s => (
            <p key={s.id} className="border border-slate-200 rounded-lg px-3 py-2 text-slate-700">
              {s.label}
              <span className="block text-xs text-slate-400">
                Jam Tayang {fmtWib(s.jam_lama)} {'->'} <strong className="text-slate-700">{fmtWib(s.jam_baru)}</strong>
              </span>
            </p>
          ))}
        </div>
      )}

      {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

      <div className="flex justify-end gap-2">
        <button
          onClick={() => putuskan('reject')}
          disabled={loading || !data}
          className="flex items-center gap-1.5 px-4 py-2 bg-red-50 hover:bg-red-100 border border-red-300 text-red-600 text-sm font-semibold rounded-lg disabled:opacity-50 transition-colors cursor-pointer"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          Tolak {TEKS[jenis].nama}
        </button>
        <button
          onClick={() => putuskan('approve')}
          disabled={loading || !data}
          className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg disabled:opacity-50 transition-colors cursor-pointer"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
          {loading ? 'Menyimpan...' : `Approve ${TEKS[jenis].nama}`}
        </button>
      </div>
    </div>
  );
}
