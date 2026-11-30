'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { APPROVAL_ROLES, USER_ROLES } from '@/lib/pic-utils';
import { fmtWib } from '@/lib/sla';
import { unduhExcel } from '@/lib/export-excel';
import ExportButtons from '../../../components/ExportButtons';
import { useDialog } from '../../../components/useDialog';
import { JENIS_NOTIFIKASI_LABEL, JenisNotifikasi } from '@/lib/notif-config';
import {
  BOBOT_LABEL, KATEGORI_TAHAPAN, MASTER_INFO, MASTER_TABS, MasterRow, TAHAPAN_LABEL, isEditOnly, isMasterKind, rowTitle,
} from '@/lib/sla-master-config';

function TabBar({ kind }: { kind: string }) {
  return (
    <div className="flex gap-1.5 mb-6 flex-wrap print:hidden">
      {MASTER_TABS.map(t => (
        <Link
          key={t.kind}
          href={`/master/sla/${t.kind}`}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
            t.kind === kind
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white border border-slate-200 text-slate-600 hover:border-blue-300 hover:text-slate-800'
          }`}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}

export default function MasterSlaListPage() {
  const { dialog, konfirmasi } = useDialog();
  const params = useParams<{ kind: string }>();
  const kind = isMasterKind(params.kind) ? params.kind : null;
  const [rows, setRows] = useState<MasterRow[]>([]);
  const [role, setRole] = useState('');
  const [error, setError] = useState('');
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    if (!kind) return;
    try {
      const res = await fetch(`/api/sla/master/${kind}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (res.ok && Array.isArray(data)) { setRows(data); setState('ok'); return; }
      setLoadError(data?.error ?? `Gagal memuat (HTTP ${res.status})`);
    } catch {
      setLoadError('Gagal menghubungi server');
    }
    setState('error');
  }, [kind]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const read = () => setRole(USER_ROLES[localStorage.getItem('active_user_id') ?? ''] ?? '');
    read();
    window.addEventListener('user-changed', read);
    return () => window.removeEventListener('user-changed', read);
  }, []);

  if (!kind) return <p className="text-sm text-slate-500">Master tidak ditemukan.</p>;
  const info = MASTER_INFO[kind];
  const boleh = APPROVAL_ROLES.includes(role);
  const tetap = isEditOnly(kind);
  const notif = kind === 'waktu-notifikasi';

  async function unduh() {
    if (kind === 'waktu-notifikasi') {
      await unduhExcel({
        judul: info.title,
        head: ['No', 'Pengingat', 'Menit Sebelum Batas', 'Status', 'Diupdate Oleh', 'Terakhir Diupdate'],
        rows: rows.map((r, i) => [i + 1, rowTitle(kind!, r), r.menit_sebelum ?? 0, r.aktif ? 'Aktif' : 'Nonaktif', r.updated_by ?? '-', fmtWib(r.updated_at)]),
        berkas: `master-${kind}.xlsx`,
      });
      return;
    }
    const kolom = kind === 'waktu-tahapan' ? ['Tahap Approval', 'Kategori'] : kind === 'bobot-task' ? ['Jenis Konten', 'Bobot'] : ['Jenis Konten', 'Tingkat Revisi'];
    await unduhExcel({
      judul: info.title,
      head: ['No', ...kolom, 'Durasi (menit)', 'Diupdate Oleh', 'Terakhir Diupdate'],
      rows: rows.map((r, i) => [
        i + 1,
        ...(kind === 'waktu-tahapan'
          ? [TAHAPAN_LABEL[r.tahapan ?? ''] ?? r.tahapan ?? '-', KATEGORI_TAHAPAN[r.tahapan ?? '']?.label ?? '-']
          : kind === 'bobot-task'
            ? [r.jenis_konten_nama ?? '-', BOBOT_LABEL[r.bobot ?? ''] ?? r.bobot ?? '-']
            : [r.jenis_konten_nama ?? '-', r.tingkat ?? '-']),
        r.durasi_menit, r.updated_by ?? '-', fmtWib(r.updated_at),
      ]),
      berkas: `master-${kind}.xlsx`,
    });
  }

  async function hapus(r: MasterRow) {
    if (!(await konfirmasi({ judul: `Hapus "${rowTitle(kind!, r)}"?`, pesan: 'Tindakan ini tidak bisa dibatalkan.', tombol: 'Hapus', bahaya: true }))) return;
    setError('');
    const res = await fetch(`/api/sla/master/${kind}/${r.id}?user_id=${localStorage.getItem('active_user_id') ?? ''}`, { method: 'DELETE' });
    if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? 'Gagal menghapus'); return; }
    load();
  }

  return (
    <div className="max-w-5xl">
      {dialog}
      <div className="flex items-start justify-between gap-4 mb-5">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900">{info.title}</h1>
          <p className="text-sm text-slate-400 mt-0.5 max-w-2xl">{info.desc}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ExportButtons onExcel={unduh} />
          {boleh && !tetap && (
            <Link href={`/master/sla/${kind}/new`} className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg shadow-sm transition-colors print:hidden">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
              Tambah
            </Link>
          )}
        </div>
      </div>

      <TabBar kind={kind} />

      {!boleh && (
        <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 mb-4">
          Hanya Head dan Manager BDSM yang dapat {tetap ? 'mengedit' : 'menambah, mengedit, dan menghapus'} data master ini.
        </p>
      )}
      {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">{error}</p>}
      {state === 'error' && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3 mb-4">
          Master tidak bisa dimuat: {loadError}. Jika tabel master belum dibuat di database ini, jalankan migrasi sekali lewat <code className="font-mono">/api/migrate-sla</code>.
        </p>
      )}

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-blue-900 text-white text-left">
              <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold w-10">No.</th>
              {notif && <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold">Pengingat</th>}
              {notif && <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold">Menit Sebelum Batas</th>}
              {notif && <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold">Status</th>}
              {kind === 'waktu-tahapan' && <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold">Tahapan</th>}
              {kind === 'waktu-tahapan' && <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold">Kategori</th>}
              {kind !== 'waktu-tahapan' && !notif && <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold">Jenis Konten</th>}
              {kind === 'bobot-task' && <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold">Bobot</th>}
              {kind === 'durasi-revisi' && <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold">Tingkat Revisi</th>}
              {!notif && <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold">Durasi (menit)</th>}
              <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold">Diupdate Oleh</th>
              <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold">Terakhir Diupdate</th>
              <th className="px-4 py-3 text-xs uppercase tracking-wider font-semibold text-right print:hidden">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => (
              <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                <td className="px-4 py-3 text-slate-400 text-xs">{i + 1}</td>
                {notif && <td className="px-4 py-3 font-medium text-slate-800">{JENIS_NOTIFIKASI_LABEL[r.jenis as JenisNotifikasi] ?? r.jenis}</td>}
                {notif && <td className="px-4 py-3 text-slate-700 tabular-nums">{r.menit_sebelum}</td>}
                {notif && (
                  <td className="px-4 py-3">
                    <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-full ${r.aktif ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{r.aktif ? 'Aktif' : 'Nonaktif'}</span>
                  </td>
                )}
                {kind === 'waktu-tahapan' && <td className="px-4 py-3 font-medium text-slate-800">{TAHAPAN_LABEL[r.tahapan ?? ''] ?? r.tahapan}</td>}
                {kind === 'waktu-tahapan' && <td className="px-4 py-3 text-slate-600">{KATEGORI_TAHAPAN[r.tahapan ?? '']?.label ?? '-'}</td>}
                {kind !== 'waktu-tahapan' && !notif && <td className="px-4 py-3 font-medium text-slate-800">{r.jenis_konten_nama}</td>}
                {kind === 'bobot-task' && <td className="px-4 py-3 text-slate-600">{BOBOT_LABEL[r.bobot ?? ''] ?? r.bobot}</td>}
                {kind === 'durasi-revisi' && <td className="px-4 py-3 text-slate-600">{r.tingkat}</td>}
                {!notif && <td className="px-4 py-3 text-slate-700 tabular-nums">{r.durasi_menit}</td>}
                <td className="px-4 py-3 text-slate-600">{r.updated_by ?? '-'}</td>
                <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{fmtWib(r.updated_at)}</td>
                <td className="px-4 py-3 print:hidden">
                  <div className="flex items-center gap-1 justify-end">
                    <Link href={`/master/sla/${kind}/${r.id}`} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors" title="Detail" aria-label="Detail">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    </Link>
                    {boleh && (
                      <>
                        <Link href={`/master/sla/${kind}/${r.id}/edit`} className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors" title="Edit" aria-label="Edit">
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                        </Link>
                        {!tetap && <button onClick={() => hapus(r)} className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer" title="Hapus" aria-label="Hapus">
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>}
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-400 text-sm">{state === 'loading' ? 'Memuat...' : state === 'error' ? 'Data tidak tersedia.' : 'Belum ada data.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {kind === 'waktu-tahapan' && (
        <p className="text-xs text-slate-400 mt-3">Tahap Approval yang tidak ada di tabel ini memakai nilai bawaan 15 menit. Durasi disalin ke task saat plotting, jadi perubahan tidak mengubah task yang sedang berjalan.</p>
      )}
    </div>
  );
}
