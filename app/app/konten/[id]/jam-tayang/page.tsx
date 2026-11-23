'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import StatusBadge from '../../../components/StatusBadge';
import { USER_ROLES, formatKontenKode } from '@/lib/pic-utils';
import { fmtWib, wibDateStr, wibHHmm } from '@/lib/sla';
import { useClockRefresh } from '@/lib/use-clock-refresh';
import { useSimNow } from '@/lib/use-sim-now';

const inputCls = 'w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow';

type Konten = {
  id: number;
  materi: string | null;
  judul: string;
  workflow_status: string;
  jenis_konten_nama: string | null;
  tanggal_tayang: string;
  tanggal_tayang_str: string;
  jam_tayang: string | null;
  plotted_at: string | null;
  now: string;
};

const BISA_DISET = ['belum_ada_jam_tayang', 'menunggu_plotting', 'to_do'];

export default function JamTayangPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [konten, setKonten] = useState<Konten | null>(null);
  const simMs = useSimNow();
  const [userId, setUserId] = useState('');
  const [tanggal, setTanggal] = useState('');
  const [jam, setJam] = useState('');
  const [error, setError] = useState('');
  const [hasil, setHasil] = useState<{ perlu_plot_ulang?: boolean; errors?: string[]; warnings?: string[]; new_status?: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/konten/${id}`, { cache: 'no-store' });
    if (!res.ok) return;
    const k: Konten = await res.json();
    setKonten(k);
    setTanggal(prev => prev || (k.jam_tayang ? wibDateStr(new Date(k.jam_tayang)) : k.tanggal_tayang_str));
    setJam(prev => prev || (k.jam_tayang ? wibHHmm(new Date(k.jam_tayang)) : ''));
  }, [id]);

  useEffect(() => { load(); setUserId(localStorage.getItem('active_user_id') ?? ''); }, [load]);
  useEffect(() => {
    const h = () => setUserId(localStorage.getItem('active_user_id') ?? '');
    window.addEventListener('user-changed', h);
    return () => window.removeEventListener('user-changed', h);
  }, []);
  useClockRefresh(load);

  async function submit() {
    setError('');
    if (!tanggal || !jam) { setError('Tanggal dan jam tayang wajib diisi'); return; }
    setLoading(true);
    const res = await fetch(`/api/konten/${id}/jam-tayang`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, tanggal, jam }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) { setError(data.error ?? 'Gagal menyimpan jam tayang'); return; }
    window.dispatchEvent(new Event('konten-changed'));
    // selesai: kembali ke Daftar Konten; bila ada peringatan/kesalahan jadwal, tetap tampil agar terbaca
    if (!data.errors?.length && !data.warnings?.length) { router.push('/konten'); return; }
    setHasil(data);
    load();
  }

  if (!konten) return <p className="text-sm text-slate-400 pt-10">Memuat...</p>;

  const role = USER_ROLES[userId] ?? '';
  const boleh = role === 'head_dm';
  const terkunci = !BISA_DISET.includes(konten.workflow_status);
  const sudahDiplot = !!konten.plotted_at;

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div>
        <button onClick={() => router.push('/konten')} className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 mb-3 cursor-pointer">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          Kembali
        </button>
        <h1 className="text-2xl font-bold text-slate-900">{konten.jam_tayang ? 'Ubah Jam Tayang' : 'Set Jam Tayang'}</h1>
        <p className="text-sm text-slate-400 mt-0.5">Head Digital Marketing menetapkan tanggal dan jam tayang. Setelah itu Head Multimedia melakukan plotting.</p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-mono text-slate-400">{formatKontenKode({ id: konten.id, jenis_konten_nama: konten.jenis_konten_nama, tanggal_tayang: konten.tanggal_tayang_str })}</p>
            <p className="font-semibold text-slate-800">{konten.materi || konten.judul}</p>
            <p className="text-xs text-slate-500 mt-0.5">{konten.jenis_konten_nama ?? '-'} · rencana tanggal tayang {konten.tanggal_tayang_str}</p>
          </div>
          <StatusBadge status={konten.workflow_status} />
        </div>
        <p className="text-xs text-slate-500">Jam tayang saat ini: <strong>{konten.jam_tayang ? fmtWib(konten.jam_tayang) : 'belum diset'}</strong> · Waktu simulasi: <strong>{fmtWib(simMs !== null ? new Date(simMs).toISOString() : konten.now)}</strong></p>
      </div>

      {!boleh && (
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
          Hanya Head Digital Marketing yang dapat menetapkan jam tayang. Pilih user Saskia Ekky di sidebar.
        </p>
      )}
      {terkunci && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
          Produksi sudah dimulai, jam tayang tidak bisa diubah. Jam tayang menjadi acuan pemenuhan SLA.
        </p>
      )}

      {boleh && !terkunci && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
          {sudahDiplot && (
            <p className="text-xs text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
              Konten ini sudah diplot. Jadwal akan dihitung dan divalidasi ulang. Jika jadwal lama tidak valid lagi,
              konten kembali ke <strong>Menunggu Plotting</strong> dengan PIC, bobot, dan jam Manager tersimpan sebagai usulan.
            </p>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Tanggal tayang</label>
              <input type="date" className={inputCls} min={wibDateStr(new Date(new Date(konten.now).getTime() + 86400000))} value={tanggal} onChange={e => setTanggal(e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Jam tayang (WIB)</label>
              <input type="time" className={inputCls} value={jam} onChange={e => setJam(e.target.value)} />
            </div>
          </div>
          {tanggal && tanggal !== konten.tanggal_tayang_str && (
            <p className="text-xs text-sky-800 bg-sky-50 border border-sky-200 rounded-lg px-3 py-2">
              Tanggal tayang akan diubah dari <strong>{konten.tanggal_tayang_str}</strong> (rencana saat input konten) menjadi <strong>{tanggal}</strong>.
            </p>
          )}
          <p className="text-xs text-slate-400">Tanggal tayang minimal besok, dan jaraknya ke jam tayang konten lain minimal satu Waktu Unggah.</p>
          {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
          <div className="flex gap-2 justify-end">
            <button onClick={() => router.push('/konten')} className="px-4 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors">Batal</button>
            <button onClick={submit} disabled={loading} className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer transition-colors">
              {loading ? 'Menyimpan...' : 'Simpan Jam Tayang'}
            </button>
          </div>
        </div>
      )}

      {hasil && (
        <div className={`rounded-xl border p-4 text-sm ${hasil.perlu_plot_ulang ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
          <p className="font-semibold">
            {hasil.perlu_plot_ulang ? 'Jam tayang disimpan. Jadwal lama tidak valid, perlu plot ulang.' : 'Jam tayang disimpan.'}
          </p>
          {hasil.errors?.map(e => <p key={e} className="mt-1 text-xs">{e}</p>)}
          {hasil.warnings?.map(w => <p key={w} className="mt-1 text-xs">Peringatan: {w}</p>)}
          <button onClick={() => router.push('/konten')} className="mt-2 text-xs font-semibold underline cursor-pointer">Kembali ke Daftar Konten</button>
        </div>
      )}
    </div>
  );
}
