'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { formatKontenKode, formatPicLabel } from '@/lib/pic-utils';
import { fmtWib } from '@/lib/sla';
import { useClockRefresh } from '@/lib/use-clock-refresh';
import type { ProdRow } from '@/lib/productivity';
import { NO_FILTER, fmtPct, periodeLabel, qsOf, type Filter } from '../helpers';
import RasioChip from '../RasioChip';
import StatusBadge from '../../components/StatusBadge';

const th = 'px-3 py-2.5 text-xs uppercase tracking-wider font-semibold';

export default function ProductivityDetailPage({ params }: { params: Promise<{ picId: string }> }) {
  const { picId } = use(params);
  const sp = useSearchParams();
  const filter: Filter = {
    ...NO_FILTER,
    bulan: sp.get('bulan') ?? '', tahun: sp.get('tahun') ?? '', dari: sp.get('dari') ?? '', sampai: sp.get('sampai') ?? '', pic: picId,
  };
  const key = qsOf(filter);
  const [row, setRow] = useState<ProdRow | null | undefined>(undefined);

  const load = useCallback(async () => {
    const res = await fetch(`/api/productivity?${key}`, { cache: 'no-store' });
    if (res.ok) setRow(((await res.json()) as { rows: ProdRow[] }).rows[0] ?? null);
  }, [key]);
  useEffect(() => { load(); }, [load]);
  useClockRefresh(load);

  if (row === undefined) return <p className="text-sm text-slate-400">Memuat...</p>;
  const back = (
    <Link href={`/productivity?${qsOf({ ...filter, pic: '' })}`} className="text-sm text-blue-600 hover:underline">← Kembali ke Monitoring Productivity</Link>
  );
  if (row === null) {
    return <div className="space-y-3">{back}<p className="text-sm text-slate-500">Tidak ada konten untuk PIC ini pada {periodeLabel(filter)}.</p></div>;
  }

  return (
    <div className="max-w-6xl space-y-5">
      {back}
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Detail Productivity — {formatPicLabel(row.nama)}</h1>
        <p className="text-sm text-slate-400 mt-0.5">Periode {periodeLabel(filter)}, dihitung dari tanggal tayang.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          ['Total Konten', String(row.total), 'text-slate-800'],
          ['Konten Selesai', String(row.selesai), 'text-slate-800'],
          ['Total Revisi', String(row.revisi), 'text-slate-800'],
          ['Rasio Keberhasilan Tanpa Revisi', fmtPct(row.rasio_berhasil), 'text-slate-800'],
          ['Rasio Revisi', fmtPct(row.rasio_revisi), 'text-slate-800'],
        ].map(([l, v, c]) => (
          <div key={l} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <p className="text-xs text-slate-400 mb-1">{l}</p>
            {l === 'Rasio Revisi' ? <RasioChip v={row.rasio_revisi} besar /> : <p className={`text-2xl font-bold ${c}`}>{v}</p>}
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-blue-900 text-white text-left">
              {['Kode Konten', 'Status', 'Total Revisi Head Multimedia', 'Total Revisi Head Digital Marketing', 'Total Revisi Manager', 'Tanggal Tayang', 'Tanggal Selesai']
                .map(h => <th key={h} className={th}>{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {row.konten.map(k => (
              <tr key={k.id} className="hover:bg-slate-50">
                <td className="px-3 py-3">
                  <Link href={`/konten/${k.id}`} className="font-mono text-blue-600 hover:underline">
                    {formatKontenKode({ id: k.id, jenis_konten_nama: k.jenis_konten_nama, tanggal_tayang: k.tanggal_tayang })}
                  </Link>
                  <span className="block text-xs text-slate-400">{k.judul}</span>
                </td>
                <td className="px-3 py-3"><StatusBadge status={k.status} /></td>
                <td className="px-3 py-3 text-right">{k.revisi_hm}</td>
                <td className="px-3 py-3 text-right">{k.revisi_dm}</td>
                <td className="px-3 py-3 text-right">{k.revisi_mgr}</td>
                <td className="px-3 py-3 whitespace-nowrap">{k.tanggal_tayang}</td>
                <td className="px-3 py-3 whitespace-nowrap">{k.status === 'done' || k.status === 'taken_down' ? fmtWib(k.selesai_at) : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
