'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { APPROVAL_ROLES, USER_ROLES } from '@/lib/pic-utils';
import { fmtWib } from '@/lib/sla';
import type { Riwayat } from '@/lib/sla-master';
import { BOBOT_LABEL, KATEGORI_TAHAPAN, MASTER_INFO, MasterRow, TAHAPAN_LABEL, isMasterKind, rowTitle } from '@/lib/sla-master-config';

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-slate-400 text-xs uppercase tracking-wide font-semibold mb-1">{label}</p>
      <p className="text-slate-800 font-medium text-sm">{value || '-'}</p>
    </div>
  );
}

export default function MasterSlaDetailPage() {
  const params = useParams<{ kind: string; id: string }>();
  const kind = isMasterKind(params.kind) ? params.kind : null;
  const [row, setRow] = useState<MasterRow | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [riwayat, setRiwayat] = useState<Riwayat[] | null>(null);
  const [riwayatBelumAktif, setRiwayatBelumAktif] = useState(false);
  const [role, setRole] = useState('');

  useEffect(() => {
    if (!kind) return;
    fetch(`/api/sla/master/${kind}/${params.id}`, { cache: 'no-store' }).then(async r => {
      if (r.ok) setRow(await r.json()); else setNotFound(true);
    });
    fetch(`/api/sla/master/${kind}/${params.id}/riwayat`, { cache: 'no-store' }).then(async r => {
      if (r.ok) setRiwayat(await r.json());
      else if ((await r.json().catch(() => null))?.belumAktif) setRiwayatBelumAktif(true);
    });
  }, [kind, params.id]);
  useEffect(() => {
    const read = () => setRole(USER_ROLES[localStorage.getItem('active_user_id') ?? ''] ?? '');
    read();
    window.addEventListener('user-changed', read);
    return () => window.removeEventListener('user-changed', read);
  }, []);

  if (!kind || notFound) return <p className="text-sm text-slate-500">Data tidak ditemukan.</p>;
  if (!row) return <p className="text-sm text-slate-400">Memuat...</p>;
  const info = MASTER_INFO[kind];

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <Link href={`/master/sla/${kind}`} className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 mb-3">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          Kembali
        </Link>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Detail {info.singular}</h1>
            <p className="text-sm text-slate-400 mt-0.5">{rowTitle(kind, row)}</p>
          </div>
          {APPROVAL_ROLES.includes(role) && (
            <Link href={`/master/sla/${kind}/${row.id}/edit`} className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-slate-700 transition-colors">Edit</Link>
          )}
        </div>
      </div>
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 grid grid-cols-2 gap-x-8 gap-y-4">
        {kind === 'waktu-tahapan' && <Item label="Tahap Approval" value={TAHAPAN_LABEL[row.tahapan ?? ''] ?? row.tahapan ?? ''} />}
        {kind === 'waktu-tahapan' && <Item label="Kategori" value={KATEGORI_TAHAPAN[row.tahapan ?? '']?.label ?? '-'} />}
        {kind === 'waktu-notifikasi' && <Item label="Pengingat" value={rowTitle(kind, row)} />}
        {kind === 'waktu-notifikasi' && <Item label="Menit Sebelum Batas" value={String(row.menit_sebelum ?? '')} />}
        {kind === 'waktu-notifikasi' && <Item label="Status" value={row.aktif ? 'Aktif' : 'Nonaktif'} />}
        {kind !== 'waktu-tahapan' && kind !== 'waktu-notifikasi' && <Item label="Jenis Konten" value={row.jenis_konten_nama ?? ''} />}
        {kind === 'bobot-task' && <Item label="Bobot" value={BOBOT_LABEL[row.bobot ?? ''] ?? row.bobot ?? ''} />}
        {kind === 'durasi-revisi' && <Item label="Tingkat Revisi" value={row.tingkat ?? ''} />}
        {kind !== 'waktu-notifikasi' && <Item label="Durasi (menit)" value={String(row.durasi_menit)} />}
        {kind !== 'waktu-tahapan' && kind !== 'waktu-notifikasi' && <Item label="Dibuat Oleh" value={row.created_by ?? ''} />}
        {kind !== 'waktu-tahapan' && kind !== 'waktu-notifikasi' && <Item label="Tanggal Dibuat" value={fmtWib(row.created_at)} />}
        <Item label="Diupdate Oleh" value={row.updated_by ?? ''} />
        <Item label="Terakhir Diupdate" value={fmtWib(row.updated_at)} />
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-800">Riwayat Perubahan</h2>
          <p className="text-xs text-slate-400 mt-0.5">Siapa yang mengubah, kapan, dan dari apa menjadi apa. Dicatat sejak fitur ini aktif.</p>
        </div>
        {riwayatBelumAktif && (
          <p className="text-xs text-amber-800 bg-amber-50 border-b border-amber-200 px-5 py-3">
            Riwayat belum aktif di database ini karena tabelnya belum dibuat. Jalankan migrasi sekali lewat <code className="font-mono">/api/migrate-sla</code>; perubahan master tetap tersimpan seperti biasa.
          </p>
        )}
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-blue-900 text-white text-left">
              {['Waktu', 'Oleh', 'Aksi', 'Perubahan'].map(h => <th key={h} className="px-4 py-2.5 text-xs uppercase tracking-wider font-semibold">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {(riwayat ?? []).map(r => (
              <tr key={r.id} className="align-top">
                <td className="px-4 py-3 whitespace-nowrap text-slate-600 tabular-nums">{fmtWib(r.waktu)}</td>
                <td className="px-4 py-3 text-slate-700">{r.oleh ?? '-'}</td>
                <td className="px-4 py-3">
                  <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-full ${r.aksi === 'dibuat' ? 'bg-emerald-100 text-emerald-700' : r.aksi === 'dihapus' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'}`}>
                    {r.aksi === 'dibuat' ? 'Dibuat' : r.aksi === 'dihapus' ? 'Dihapus' : 'Diubah'}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-700">
                  <ul className="space-y-0.5">
                    {r.perubahan.map(p => (
                      <li key={p.field}>
                        <span className="text-slate-500">{p.field}: </span>
                        {p.dari !== null && p.ke !== null
                          ? <><span className="text-red-600">{p.dari}</span> <span className="text-slate-400">→</span> <span className="text-emerald-700 font-medium">{p.ke}</span></>
                          : <span className="font-medium">{p.ke ?? p.dari}</span>}
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
            {riwayat !== null && riwayat.length === 0 && !riwayatBelumAktif && (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">Belum ada perubahan yang tercatat.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
