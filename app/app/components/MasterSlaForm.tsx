'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { BOBOT_LABEL, KATEGORI_TAHAPAN, MASTER_INFO, MasterKind, MasterRow, TAHAPAN_LABEL, rowTitle } from '@/lib/sla-master-config';
import { APPROVAL_ROLES, USER_ROLES } from '@/lib/pic-utils';

const inputCls = 'w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow';

type Jenis = { id: number; nama: string };

/** Form tambah/edit master durasi; dibuka sebagai halaman sendiri (bukan modal). */
export default function MasterSlaForm({ kind, id }: { kind: MasterKind; id?: string }) {
  const router = useRouter();
  const info = MASTER_INFO[kind];
  const [jenisList, setJenisList] = useState<Jenis[]>([]);
  const [tahapan, setTahapan] = useState('');
  const [bobot, setBobot] = useState('');
  const [tingkat, setTingkat] = useState('');
  const [jenisId, setJenisId] = useState('');
  const [durasi, setDurasi] = useState('');
  const [menitSebelum, setMenitSebelum] = useState('');
  const [aktif, setAktif] = useState(true);
  const [jenisNotif, setJenisNotif] = useState('');
  const [role, setRole] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(!id);

  useEffect(() => {
    const read = () => setRole(USER_ROLES[localStorage.getItem('active_user_id') ?? ''] ?? '');
    read();
    window.addEventListener('user-changed', read);
    fetch('/api/master/jenis-konten').then(r => (r.ok ? r.json() : [])).then(setJenisList).catch(() => {});
    if (id) {
      fetch(`/api/sla/master/${kind}/${id}`)
        .then(r => (r.ok ? r.json() : null))
        .then((row: MasterRow | null) => {
          if (!row) { setError('Data tidak ditemukan'); return; }
          setTahapan(row.tahapan ?? '');
          setBobot(row.bobot ?? '');
          setTingkat(row.tingkat ?? '');
          setJenisId(row.jenis_konten_id ? String(row.jenis_konten_id) : '');
          setDurasi(String(row.durasi_menit));
          setMenitSebelum(row.menit_sebelum ? String(row.menit_sebelum) : '');
          setAktif(row.aktif ?? true);
          setJenisNotif(row.jenis ?? '');
          setLoaded(true);
        });
    }
    return () => window.removeEventListener('user-changed', read);
  }, [kind, id]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    const res = await fetch(id ? `/api/sla/master/${kind}/${id}` : `/api/sla/master/${kind}`, {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: localStorage.getItem('active_user_id'),
        tahapan, bobot, tingkat, jenis_konten_id: jenisId ? Number(jenisId) : undefined, durasi_menit: Number(durasi),
        menit_sebelum: menitSebelum, aktif,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) { setError(data.error ?? 'Gagal menyimpan'); return; }
    router.push(`/master/sla/${kind}`);
  }

  const boleh = APPROVAL_ROLES.includes(role);

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <div>
        <Link href={`/master/sla/${kind}`} className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 mb-3">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          Kembali
        </Link>
        <h1 className="text-2xl font-bold text-slate-900">{id ? 'Edit' : 'Tambah'} {info.singular}</h1>
        <p className="text-sm text-slate-400 mt-0.5">{info.desc}</p>
      </div>

      {!boleh && (
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
          Hanya Head dan Manager BDSM yang dapat mengubah master ini.
        </p>
      )}

      <form onSubmit={submit} className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4">
        {kind === 'waktu-tahapan' && (
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Tahap Approval <span className="text-red-500">*</span></label>
            <select className={inputCls} value={tahapan} onChange={e => setTahapan(e.target.value)}>
              <option value="">-- Pilih --</option>
              {Object.entries(TAHAPAN_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            {tahapan && KATEGORI_TAHAPAN[tahapan] && (
              <p className="text-xs text-slate-500 mt-1.5">
                Kategori: <strong>{KATEGORI_TAHAPAN[tahapan].label}</strong>. {KATEGORI_TAHAPAN[tahapan].keterangan}
              </p>
            )}
          </div>
        )}

        {kind === 'waktu-notifikasi' && (
          <>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Pengingat</label>
              <input className={inputCls} value={rowTitle(kind, { id: 0, durasi_menit: 0, jenis: jenisNotif })} disabled />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1.5">Menit sebelum batas <span className="text-red-500">*</span></label>
              <input type="number" min={1} step={1} className={inputCls} value={menitSebelum} onChange={e => setMenitSebelum(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
              <input type="checkbox" checked={aktif} onChange={e => setAktif(e.target.checked)} className="w-4 h-4 accent-blue-600" />
              Pengingat aktif
            </label>
          </>
        )}

        {kind !== 'waktu-tahapan' && kind !== 'waktu-notifikasi' && (
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Jenis konten <span className="text-red-500">*</span></label>
            <select className={inputCls} value={jenisId} onChange={e => setJenisId(e.target.value)}>
              <option value="">-- Pilih --</option>
              {jenisList.map(j => <option key={j.id} value={j.id}>{j.nama}</option>)}
            </select>
          </div>
        )}

        {kind === 'bobot-task' && (
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Bobot <span className="text-red-500">*</span></label>
            <select className={inputCls} value={bobot} onChange={e => setBobot(e.target.value)}>
              <option value="">-- Pilih --</option>
              {Object.entries(BOBOT_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
        )}

        {kind === 'durasi-revisi' && (
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Tingkat revisi <span className="text-red-500">*</span></label>
            <select className={inputCls} value={tingkat} onChange={e => setTingkat(e.target.value)}>
              <option value="">-- Pilih --</option>
              {['Minor', 'Major'].map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
        )}

        {kind !== 'waktu-notifikasi' && <div>
          <label className="block text-sm font-medium text-slate-700 mb-1.5">
            {kind === 'bobot-task' ? 'Durasi produksi (menit)' : kind === 'durasi-revisi' ? 'Durasi revisi (menit)' : 'Durasi maksimal (menit)'} <span className="text-red-500">*</span>
          </label>
          <input type="number" min={1} step={1} className={inputCls} value={durasi} onChange={e => setDurasi(e.target.value)} />
        </div>}

        {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        <div className="flex gap-2 justify-end">
          <Link href={`/master/sla/${kind}`} className="px-4 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-50 transition-colors">Batal</Link>
          <button type="submit" disabled={saving || !loaded || !boleh} className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer transition-colors">
            {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </form>
    </div>
  );
}
