'use client';

import { Fragment, use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { formatKontenKode, formatPicLabel } from '@/lib/pic-utils';
import { fmtDurasi, fmtWib } from '@/lib/sla';
import { useClockRefresh } from '@/lib/use-clock-refresh';
import { useSimNow } from '@/lib/use-sim-now';
import type { DetailJenis } from '@/lib/sla-report';

// Hasil API (tanggal sebagai teks ISO)
type Row = {
  konten_id: number; judul: string; jenis_konten_nama: string | null; tanggal_tayang: string; bobot: string | null;
  tahap: string; label: string; attempt: number; tingkat: string | null; jatah_menit: number;
  rencana_mulai: string | null; rencana_selesai: string | null; diterima: string | null; mulai: string | null; selesai: string | null; batas: string | null;
  durasi_aktual_menit: number | null; keputusan: string | null;
  hasil: 'on_time' | 'over' | 'melewati' | 'berjalan' | 'belum'; over_menit: number; lebih_awal: boolean;
};
type Resp = {
  jenis: DetailJenis; nama: string; now: string; bulan: number | null; tahun: number | null;
  ringkasan: { selesai: number; tepat_waktu: number; terlambat: number; ditolak: number; lebih_awal: number; menunggu: number; jumlah_pause: number; menit_pause: number };
  rows: Row[];
};

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const TAB_ID: Record<DetailJenis, string> = { produksi: 'pic', approval: 'approver', publish: 'sosmed' };
const JUDUL: Record<DetailJenis, string> = { produksi: 'Produksi', approval: 'Approval', publish: 'Publish' };
const th = 'px-3 py-2.5 text-xs uppercase tracking-wider font-semibold';
const mnt = (v: number | null) => (v === null ? '-' : fmtDurasi(v));

function Hasil({ r }: { r: Row }) {
  if (r.hasil === 'on_time') return <span className="text-emerald-600 font-semibold">On-time</span>;
  if (r.hasil === 'over') return <span className="text-red-600 font-semibold">Over {fmtDurasi(r.over_menit)}</span>;
  if (r.hasil === 'melewati') return <span className="text-red-600 font-semibold">Melewati batas</span>;
  if (r.hasil === 'berjalan') return <span className="text-blue-600 font-semibold">{r.tahap === 'unggah' ? 'Menunggu' : 'Berjalan'}</span>;
  return <span className="text-slate-400">Belum</span>;
}

function KontenCell({ r }: { r: Row }) {
  return (
    <td className="px-3 py-3 min-w-[200px]">
      <Link href={`/konten/${r.konten_id}`} className="font-medium text-blue-600 hover:underline">{r.judul}</Link>
      <span className="block text-xs text-slate-400 font-mono">{formatKontenKode({ id: r.konten_id, jenis_konten_nama: r.jenis_konten_nama, tanggal_tayang: r.tanggal_tayang })}</span>
    </td>
  );
}

const pad = 'px-3 py-3 whitespace-nowrap text-slate-600 tabular-nums';

export default function MonitoringDetailPage({ params }: { params: Promise<{ jenis: string; nama: string }> }) {
  const { jenis: jenisParam, nama: namaParam } = use(params);
  const jenis = jenisParam as DetailJenis;
  const nama = decodeURIComponent(namaParam);
  const [data, setData] = useState<Resp | null>(null);
  const simMs = useSimNow();
  const [filter, setFilter] = useState<{ bulan: string; tahun: string }>({ bulan: '', tahun: '' });

  const load = useCallback(async () => {
    const sp = new URLSearchParams(window.location.search);
    const f = { bulan: sp.get('bulan') ?? '', tahun: sp.get('tahun') ?? '' };
    setFilter(f);
    const qs = new URLSearchParams({ jenis, nama });
    if (f.bulan) qs.set('bulan', f.bulan);
    if (f.tahun) qs.set('tahun', f.tahun);
    const res = await fetch(`/api/sla/monitoring/detail?${qs}`, { cache: 'no-store' });
    if (res.ok) setData(await res.json());
  }, [jenis, nama]);
  useEffect(() => { load(); }, [load]);
  useClockRefresh(load);

  if (!['produksi', 'approval', 'publish'].includes(jenis)) return <p className="text-sm text-slate-500">Halaman tidak ditemukan.</p>;
  if (!data) return <p className="text-sm text-slate-400">Memuat...</p>;

  const back = new URLSearchParams({ tab: TAB_ID[jenis] });
  if (filter.bulan) back.set('bulan', filter.bulan);
  if (filter.tahun) back.set('tahun', filter.tahun);
  const periode = data.bulan && data.tahun ? `${BULAN[data.bulan - 1]} ${data.tahun}` : data.bulan ? BULAN[data.bulan - 1] : data.tahun ? String(data.tahun) : 'Semua periode';
  const r = data.ringkasan;
  // produksi dan approval: baris dikelompokkan per konten (sudah berurutan menurut konten)
  const grup: { k: Row; items: Row[] }[] = [];
  for (const x of data.rows) {
    const g = grup[grup.length - 1];
    if (g && g.k.konten_id === x.konten_id) g.items.push(x); else grup.push({ k: x, items: [x] });
  }
  const kartu: [string, number, string][] = jenis === 'approval'
    ? [['Keputusan', r.selesai, 'text-slate-800'], ['On-time', r.tepat_waktu, 'text-emerald-600'], ['Over', r.terlambat, 'text-red-600'], ['Lebih Awal', r.lebih_awal, 'text-slate-800'], ['Ditolak', r.ditolak, 'text-slate-800']]
    : jenis === 'publish'
      ? [['Total Upload', r.selesai, 'text-slate-800'], ['On-time', r.tepat_waktu, 'text-emerald-600'], ['Over', r.terlambat, 'text-red-600'], ['Lebih Awal', r.lebih_awal, 'text-slate-800']]
      : [['Pekerjaan Selesai', r.selesai, 'text-slate-800'], ['On-time', r.tepat_waktu, 'text-emerald-600'], ['Over', r.terlambat, 'text-red-600'], ['Sedang Berjalan', r.menunggu, 'text-blue-600'], ['Jumlah Pause', r.jumlah_pause, 'text-slate-800'], ['Total Menit Pause', r.menit_pause, 'text-slate-800']];

  const head = jenis === 'produksi'
    ? ['#', 'Kode Konten', 'Pekerjaan', 'Bobot', 'Aktual', 'Durasi', 'Batas', 'Hasil']
    : jenis === 'approval'
      ? ['#', 'Kode Konten', 'Putaran', 'Diterima', 'Batas', 'Diputuskan', 'Keputusan', 'Hasil']
      : ['Konten', 'Jadwal Upload', 'Diunggah', 'Batas', 'Waktu Upload', 'Hasil'];

  return (
    <div className="max-w-6xl space-y-5">
      <Link href={`/monitoring?${back}`} className="text-sm text-blue-600 hover:underline">← Kembali ke Monitoring SLA</Link>
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Detail {JUDUL[jenis]}: {jenis === 'produksi' ? formatPicLabel(nama) : nama}</h1>
        <p className="text-sm text-slate-400 mt-0.5">Periode {periode}, dihitung dari tanggal tayang. Rincian di balik angka pada tab {JUDUL[jenis]}. Waktu simulasi {fmtWib(simMs !== null ? new Date(simMs).toISOString() : data.now)}.</p>
      </div>

      <div className={`grid grid-cols-2 gap-4 ${kartu.length === 6 ? 'lg:grid-cols-6' : kartu.length === 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
        {kartu.map(([l, v, c]) => (
          <div key={l} className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
            <p className="text-xs text-slate-400 mb-1">{l}</p>
            <p className={`text-2xl font-bold ${c}`}>{v}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-blue-900 text-white text-left">{head.map(h => <th key={h} className={th}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {(jenis === 'publish' ? data.rows : []).map((x, i) => (
              <tr key={`${x.konten_id}-${x.tahap}-${x.attempt}-${i}`} className="hover:bg-slate-50 align-top">
                <KontenCell r={x} />
                {jenis === 'publish' && (
                  <>
                    <td className={pad}>{x.rencana_mulai ? `${fmtWib(x.rencana_mulai)} – ${fmtWib(x.rencana_selesai).slice(11)}` : '-'}</td>
                    <td className={pad}>{x.selesai ? fmtWib(x.selesai) : '-'}</td>
                    <td className={pad}>{fmtWib(x.batas)}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-600">{x.lebih_awal ? 'Lebih awal' : mnt(x.durasi_aktual_menit)}</td>
                  </>
                )}
                <td className="px-3 py-3 whitespace-nowrap"><Hasil r={x} /></td>
              </tr>
            ))}
            {(jenis === 'approval' || jenis === 'produksi') && grup.map((g, gi) => {
              const menunggu = g.items.filter(x => !x.selesai).length;
              const putusan = g.items.length - menunggu;
              // nomor dan kode konten menyatu (rowspan) di sepanjang baris putaran konten yang sama
              return (
                <Fragment key={g.k.konten_id}>
                  {g.items.map((x, i) => (
                    <tr key={`${x.attempt}-${i}`} className={`hover:bg-slate-50 align-top ${i === 0 ? 'border-t-2 border-slate-300' : ''}`}>
                      {i === 0 && (
                        <>
                          <td rowSpan={g.items.length} className="px-3 py-3 text-center text-slate-400 border-r border-slate-200">{gi + 1}</td>
                          <td rowSpan={g.items.length} className="px-3 py-3 min-w-[200px] border-r border-slate-200">
                            <Link href={`/konten/${g.k.konten_id}`} className="font-mono font-medium text-blue-600 hover:underline">
                              {formatKontenKode({ id: g.k.konten_id, jenis_konten_nama: g.k.jenis_konten_nama, tanggal_tayang: g.k.tanggal_tayang })}
                            </Link>
                            <span className="block text-xs text-slate-500">{g.k.judul}</span>
                            <span className="block text-xs text-slate-400 mt-0.5">
                              {jenis === 'approval'
                                ? `${putusan} keputusan${menunggu > 0 ? ` · ${menunggu} menunggu` : ''}`
                                : `${putusan} pekerjaan selesai${menunggu > 0 ? ` · ${menunggu} berjalan` : ''}`}
                            </span>
                          </td>
                        </>
                      )}
                      {jenis === 'approval' ? (
                        <>
                          <td className="px-3 py-3 whitespace-nowrap text-slate-700">{x.attempt === 1 ? 'Pengerjaan awal' : `Revisi ${x.attempt - 1}`}</td>
                          <td className={pad}>{fmtWib(x.diterima)}</td>
                          <td className={pad}>{fmtWib(x.batas)}</td>
                          <td className={pad}>{x.selesai ? <>{fmtWib(x.selesai)}{x.lebih_awal && <span className="block text-xs text-slate-400">(lebih awal)</span>}</> : '-'}</td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            {x.keputusan === 'approve' ? <span className="text-emerald-700 font-medium">Disetujui</span>
                              : x.keputusan === 'reject' ? <span className="text-red-700 font-medium">Ditolak{x.tingkat ? ` (${x.tingkat})` : ''}</span>
                              : <span className="text-slate-400">Menunggu</span>}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-3 py-3 whitespace-nowrap text-slate-700">
                            {x.tahap === 'revisi' ? `Revisi ${g.items.slice(0, i + 1).filter(y => y.tahap === 'revisi').length}${x.tingkat ? ` (${x.tingkat})` : ''}` : 'Pengerjaan awal'}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap text-slate-600">{x.tahap === 'revisi' ? '-' : `${x.bobot ? x.bobot.charAt(0).toUpperCase() + x.bobot.slice(1) : '-'} · ${fmtDurasi(x.jatah_menit)}`}</td>
                          <td className={pad}>{x.mulai ? `${fmtWib(x.mulai)} – ${x.selesai ? fmtWib(x.selesai).slice(11) : '...'}` : '-'}</td>
                          <td className="px-3 py-3 whitespace-nowrap text-slate-600">{x.durasi_aktual_menit !== null ? `${mnt(x.durasi_aktual_menit)} dari ${fmtDurasi(x.jatah_menit)}` : '-'}</td>
                          <td className={pad}>{fmtWib(x.batas)}</td>
                        </>
                      )}
                      <td className="px-3 py-3 whitespace-nowrap"><Hasil r={x} /></td>
                    </tr>
                  ))}
                </Fragment>
              );
            })}
            {data.rows.length === 0 && (
              <tr><td colSpan={head.length} className="px-5 py-10 text-center text-slate-400">Belum ada data untuk {nama} pada periode ini.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-400">
        Jumlah baris selesai sama dengan angka pada tab. {jenis === 'produksi' && 'Produksi dan revisi dihitung sebagai pekerjaan masing-masing. '}
        {jenis === 'approval' && 'Baris "Menunggu" adalah konten yang sedang menunggu keputusan di tahap ini dan belum masuk hitungan. Keputusan sebelum jadwal approval dibuka ditandai (lebih awal) dan tetap dihitung On-time. '}
        {jenis === 'publish' && 'Waktu upload dihitung sejak jadwal upload dibuka; upload sebelum jadwal upload dibuka ditandai Lebih awal. '}
        Klik judul konten untuk membuka detailnya.
      </p>
    </div>
  );
}
