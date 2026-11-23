'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import StatusBadge from '../components/StatusBadge';
import { DateField, FilterCard, SelectField } from '../components/FilterCard';
import { formatKontenKode, formatPicLabel } from '@/lib/pic-utils';
import { fmtWib } from '@/lib/sla';
import { useClockRefresh } from '@/lib/use-clock-refresh';
import { unduhExcel as exportExcel } from '@/lib/export-excel';
import ExportButtons from '../components/ExportButtons';
import type { ProdRow } from '@/lib/productivity';
import { BULAN, NO_FILTER, fmtPct, periodeLabel, qsOf, type Filter } from './helpers';
import RasioChip from './RasioChip';

type Resp = { rows: ProdRow[]; pics: { id: number; nama: string }[] };
const th = 'px-2 py-3 text-[11px] uppercase tracking-wide font-semibold text-center align-middle border-r border-blue-800 last:border-r-0';
// [judul kolom, lebar minimum] supaya judul panjang terbagi rapi dan angka sejajar di bawahnya
const KOLOM: [string, string][] = [
  ['No', 'w-10'], ['PIC', 'min-w-[160px]'], ['Total Konten', 'min-w-[70px]'], ['Total Konten Selesai', 'min-w-[80px]'],
  ['Total Konten Todo', 'min-w-[70px]'], ['Total Konten On-Progress', 'min-w-[90px]'], ['Menunggu Approval Head Multimedia', 'min-w-[100px]'],
  ['Menunggu Approval Head Digital Marketing', 'min-w-[110px]'], ['Menunggu Approval Manager Promo', 'min-w-[100px]'],
  ['Total Konten Belum Di Approve', 'min-w-[100px]'], ['Total Revisi', 'min-w-[70px]'], ['Total Konten Berhasil Tanpa Revisi', 'min-w-[100px]'],
  ['Rasio Keberhasilan Tanpa Revisi', 'min-w-[100px]'], ['Rasio Revisi', 'min-w-[80px]'], ['Aksi', 'w-14'],
];

export default function ProductivityPage() {
  const [data, setData] = useState<Resp | null>(null);
  const [applied, setApplied] = useState<Filter>(NO_FILTER);
  const [draft, setDraft] = useState<Filter>(NO_FILTER);
  const [now, setNow] = useState<string | null>(null);
  const [popup, setPopup] = useState<ProdRow | null>(null);

  const load = useCallback(async (f: Filter) => {
    const res = await fetch(`/api/productivity?${qsOf(f)}`, { cache: 'no-store' });
    if (res.ok) setData(await res.json());
    const c = await fetch('/api/sim-clock', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
    if (c?.now) setNow(c.now);
  }, []);

  // default tampil per bulan: bulan dan tahun simulasi saat ini
  useEffect(() => {
    (async () => {
      const c = await fetch('/api/sim-clock', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
      const d = c?.now ? new Date(c.now) : new Date();
      const wib = new Date(d.getTime() + 7 * 3600_000);
      const f = { ...NO_FILTER, bulan: String(wib.getUTCMonth() + 1), tahun: String(wib.getUTCFullYear()) };
      setApplied(f); setDraft(f); load(f);
    })();
  }, [load]);
  useClockRefresh(() => load(applied));

  if (!data) return <p className="text-sm text-slate-400">Memuat...</p>;
  const tahunSekarang = Number((now ?? new Date().toISOString()).slice(0, 4));
  const tahunOpsi = Array.from({ length: 5 }, (_, i) => tahunSekarang - 2 + i);

  function apply() { setApplied(draft); load(draft); }
  function reset() { setDraft(NO_FILTER); setApplied(NO_FILTER); load(NO_FILTER); }

  async function unduhExcel() {
    await exportExcel({
      judul: 'Monitoring Productivity', subjudul: `Periode ${periodeLabel(applied)}`,
      head: ['No', 'PIC', 'Total Konten', 'Total Konten Selesai', 'Total Konten Todo', 'Total Konten On-Progress', 'Menunggu Approval Head Multimedia',
        'Menunggu Approval Head Digital Marketing', 'Menunggu Approval Manager Promo', 'Total Konten Belum Di Approve', 'Total Revisi',
        'Total Konten Berhasil Tanpa Revisi', 'Rasio Keberhasilan Tanpa Revisi', 'Rasio Revisi'],
      rows: data!.rows.map((r, i) => [i + 1, r.nama, r.total, r.selesai, r.todo, r.on_progress, r.app_hm, r.app_dm, r.app_mgr, r.pending,
        r.revisi, r.tanpa_revisi, fmtPct(r.rasio_berhasil), fmtPct(r.rasio_revisi)]),
      berkas: `monitoring-productivity-${applied.tahun || 'semua'}-${applied.bulan || 'semua'}.xlsx`, sheet: 'Productivity',
    });
  }

  const num = (v: number) => <td className="px-3 py-3 text-center">{v}</td>;

  return (
    <div className="max-w-full space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900">Monitoring Productivity</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Rekap pengerjaan konten per PIC. Periode dihitung dari tanggal tayang; konten Cancelled tidak dihitung.
          </p>
        </div>
        <ExportButtons onExcel={unduhExcel} />
      </div>

      <FilterCard title={`Filter — ${periodeLabel(applied)}`} onApply={apply} onReset={reset}>
        <SelectField label="Bulan" value={draft.bulan} onChange={v => setDraft({ ...draft, bulan: v })}
          options={[{ value: '', label: 'Semua Bulan' }, ...BULAN.map((b, i) => ({ value: String(i + 1), label: b }))]} />
        <SelectField label="Tahun" value={draft.tahun} onChange={v => setDraft({ ...draft, tahun: v })}
          options={[{ value: '', label: 'Semua Tahun' }, ...tahunOpsi.map(y => ({ value: String(y), label: String(y) }))]} />
        <DateField label="Tanggal Tayang Dari" value={draft.dari} onChange={v => setDraft({ ...draft, dari: v })} />
        <DateField label="Tanggal Tayang Sampai" value={draft.sampai} onChange={v => setDraft({ ...draft, sampai: v })} />
        <SelectField label="PIC" value={draft.pic} onChange={v => setDraft({ ...draft, pic: v })}
          options={[{ value: '', label: 'Semua PIC' }, ...data.pics.map(p => ({ value: String(p.id), label: formatPicLabel(p.nama) }))]} />
      </FilterCard>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-blue-900 text-white">
              {KOLOM.map(([h, w]) => <th key={h} className={`${th} ${w}`}>{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-300">
            {data.rows.map((r, i) => (
              <tr key={r.pic_id} className="hover:bg-slate-50">
                <td className="px-3 py-3 text-center text-slate-400">{i + 1}</td>
                <td className="px-3 py-3 font-medium text-slate-800 whitespace-nowrap">{formatPicLabel(r.nama)}</td>
                {num(r.total)}{num(r.selesai)}{num(r.todo)}{num(r.on_progress)}{num(r.app_hm)}{num(r.app_dm)}{num(r.app_mgr)}
                <td className="px-3 py-3 text-center">
                  {r.pending > 0
                    ? <button type="button" onClick={() => setPopup(r)} className="text-blue-600 font-semibold underline cursor-pointer">{r.pending}</button>
                    : 0}
                </td>
                {num(r.revisi)}{num(r.tanpa_revisi)}
                <td className="px-3 py-3 text-center">{fmtPct(r.rasio_berhasil)}</td>
                <td className="px-3 py-3 text-center"><RasioChip v={r.rasio_revisi} /></td>
                <td className="px-3 py-3 text-center print:hidden">
                  <Link href={`/productivity/${r.pic_id}?${qsOf({ ...applied, pic: '' })}`} aria-label={`Detail ${r.nama}`} title="Lihat detail"
                    className="inline-flex w-8 h-8 items-center justify-center rounded border border-slate-300 text-slate-600 hover:bg-slate-50">
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
                    </svg>
                  </Link>
                </td>
              </tr>
            ))}
            {data.rows.length === 0 && (
              <tr><td colSpan={15} className="px-5 py-10 text-center text-slate-400">Belum ada konten ber-PIC pada periode ini.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-slate-400">
        Konten selesai = Done dan Taken Down. Total Konten On-Progress termasuk konten yang sedang direvisi dan yang menunggu upload. Rasio dihitung terhadap Total Konten Selesai;
        rasio revisi tampil sebagai chip: di bawah 10% hijau, 10–15% kuning, di atas 15% merah. Klik angka Total Konten Belum Di Approve untuk melihat daftar kontennya.
      </p>

      {popup && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 print:hidden" onClick={() => setPopup(null)}>
          <div role="dialog" aria-label="Konten pending approval" className="bg-white rounded-xl shadow-xl w-full max-w-xl max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h2 className="font-semibold text-slate-800">Konten Belum Di Approve — {formatPicLabel(popup.nama)}</h2>
              <button type="button" onClick={() => setPopup(null)} aria-label="Tutup" className="text-slate-400 hover:text-slate-700 text-xl leading-none cursor-pointer">×</button>
            </div>
            <ul className="divide-y divide-slate-100">
              {popup.konten.filter(k => k.status.startsWith('pending_')).map(k => (
                <li key={k.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <Link href={`/konten/${k.id}`} className="min-w-0">
                    <span className="block text-sm font-medium text-blue-600 hover:underline truncate">{k.judul}</span>
                    <span className="block text-xs text-slate-400 font-mono">{formatKontenKode({ id: k.id, jenis_konten_nama: k.jenis_konten_nama, tanggal_tayang: k.tanggal_tayang })}</span>
                  </Link>
                  <StatusBadge status={k.status} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {now && <p className="text-[11px] text-slate-300 print:hidden">Waktu simulasi {fmtWib(now)}</p>}
    </div>
  );
}
