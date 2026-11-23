'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import StatusBadge, { statusLabel } from '../components/StatusBadge';
import { formatKontenKode, formatPicLabel } from '@/lib/pic-utils';
import { fmtDurasi, fmtJam, fmtWib } from '@/lib/sla';
import { useClockRefresh } from '@/lib/use-clock-refresh';
import { useSimNow } from '@/lib/use-sim-now';
import { unduhExcel as exportExcel } from '@/lib/export-excel';
import ExportButtons from '../components/ExportButtons';
import { FilterCard, PillTabs, SelectField } from '../components/FilterCard';
import { STATUS_TAYANG as CHIP, StatusTayangChip as SlaChip, terlambatText as overText, type Tayang, type TahapTerlambat as TahapOver } from '../components/StatusTayang';

type KontenMon = {
  id: number; judul: string; tanggal_tayang: string; jam_tayang: string | null; jenis_konten_nama: string | null;
  bobot: string | null; pics: string[]; status: string; revisi_count: number; revisi_minor: number; revisi_major: number;
  kelebihan_tayang_menit: number | null; estimasi_kelebihan_menit: number | null; status_tayang: Tayang; tahap_over: TahapOver[];
};
type TerlambatItem = { konten_id: number; judul: string; jenis_konten_nama: string | null; tanggal_tayang: string; tahap: string; label: string; attempt: number; over_menit: number; berjalan: false };
type PicSum = { nama: string; peran: string; total_task: number; on_progress: number; tepat_waktu: number; over: number; bobot_minor: number; bobot_major: number; jumlah_revisi: number; revisi_minor: number; revisi_major: number; jumlah_pause: number; menit_pause: number; terlambat: TerlambatItem[] };
type ApproverSum = { nama: string; peran: string; keputusan: number; on_time: number; over: number; approve: number; reject: number; lebih_awal: number; revisi_minor: number; revisi_major: number; revisi_lain: number; terlambat: TerlambatItem[] };
type UploaderSum = { nama: string; total: number; on_time: number; over: number; lebih_awal: number; terlambat: TerlambatItem[] };
type Data = { now: string; bulan: number | null; tahun: number | null; konten: KontenMon[]; per_pic: PicSum[]; per_approver: ApproverSum[]; per_uploader: UploaderSum[] };
type Tab = 'konten' | 'pic' | 'approver' | 'sosmed';

const SELESAI = ['done', 'taken_down'];
const mnt = (v: number | null) => (v === null || v === undefined ? '-' : fmtDurasi(v));
const th = 'px-3 py-2.5 text-xs uppercase tracking-wider font-semibold';
function Card({ label, value, cls, active, onClick }: { label: string; value: number; cls: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left bg-white rounded-xl border shadow-sm p-4 cursor-pointer transition-colors ${active ? 'border-blue-500 ring-2 ring-blue-200' : 'border-slate-200 hover:border-blue-300'}`}
    >
      <p className="text-xs text-slate-400 mb-1">{label}</p>
      <p className={`text-2xl font-bold ${cls}`}>{value}</p>
    </button>
  );
}

/** Angka "Over" yang bisa diklik untuk membuka popup daftar konten yang Over. */
function AngkaTerlambat({ n, onClick }: { n: number; onClick: () => void }) {
  return n > 0
    ? <button type="button" onClick={onClick} title="Klik untuk melihat konten yang Over" className="text-red-600 font-semibold underline cursor-pointer">{n}</button>
    : <>{n}</>;
}

/** Ikon mata: membuka halaman rincian tiap tab (Produksi, Approval, Publish) untuk orang itu. */
function AksiDetail({ jenis, nama, filter, tab }: { jenis: 'produksi' | 'approval' | 'publish'; nama: string; filter: Filter; tab: Tab }) {
  const qs = new URLSearchParams({ tab });
  if (filter.bulan) qs.set('bulan', filter.bulan);
  if (filter.tahun) qs.set('tahun', filter.tahun);
  return (
    <Link
      href={`/monitoring/${jenis}/${encodeURIComponent(nama)}?${qs}`}
      aria-label={`Detail ${nama}`}
      title="Lihat detail"
      className="inline-flex w-8 h-8 items-center justify-center rounded border border-slate-300 text-slate-600 hover:bg-slate-50"
    >
      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
      </svg>
    </Link>
  );
}


/** Judul kolom: teks biasa, atau [judul, [anak...]] untuk header bertingkat (mis. Revisi: Minor | Major). */
type Head = string | [string, string[]];

function Table({ head, children, empty, cols }: { head: Head[]; children: React.ReactNode; empty: string | null; cols: number }) {
  const bertingkat = head.some(h => Array.isArray(h));
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-blue-900 text-white text-left">
            {head.map(h => Array.isArray(h)
              ? <th key={h[0]} colSpan={h[1].length} className={`${th} text-center border-b border-blue-700`}>{h[0]}</th>
              : <th key={h} rowSpan={bertingkat ? 2 : 1} className={th}>{h}</th>)}
          </tr>
          {bertingkat && (
            <tr className="bg-blue-900 text-white text-left">
              {head.flatMap(h => Array.isArray(h) ? h[1].map(s => <th key={`${h[0]}-${s}`} className={`${th} text-center`}>{s}</th>) : [])}
            </tr>
          )}
        </thead>
        <tbody className="divide-y divide-slate-100">
          {children}
          {empty && <tr><td colSpan={cols} className="px-5 py-10 text-center text-slate-400">{empty}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

type Filter = { bulan: string; tahun: string; pic: string; jenis: string; status: '' | 'aktif' | 'selesai'; tayang: '' | Tayang; tahapOver: string };
const NO_FILTER: Filter = { bulan: '', tahun: '', pic: '', jenis: '', status: '', tayang: '', tahapOver: '' };
const TAHAP_OPSI = [
  ['produksi', 'Produksi'], ['revisi', 'Revisi'], ['head_multimedia', 'Approval Head Multimedia'],
  ['head_dm', 'Approval Head Digital Marketing'], ['manager_smbd', 'Approval Manager BDSM'], ['unggah', 'Upload Publikasi'],
] as const;

export default function MonitoringPage() {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const simMs = useSimNow();
  const [tab, setTab] = useState<Tab>('konten');
  const [applied, setApplied] = useState<Filter>(NO_FILTER);
  const [draft, setDraft] = useState<Filter>(NO_FILTER);
  const [overPopup, setOverPopup] = useState<KontenMon | null>(null);
  const [terlambatPopup, setTerlambatPopup] = useState<{ title: string; items: TerlambatItem[] } | null>(null);

  const load = useCallback(async (f: Filter) => {
    const qs = new URLSearchParams();
    if (f.bulan) qs.set('bulan', f.bulan);
    if (f.tahun) qs.set('tahun', f.tahun);
    const res = await fetch(`/api/sla/monitoring?${qs}`, { cache: 'no-store' });
    if (res.ok) setData(await res.json());
  }, []);
  useEffect(() => {
    // dibuka kembali dari halaman rincian: pulihkan tab dan periode dari URL
    const sp = new URLSearchParams(window.location.search);
    const f = { ...NO_FILTER, bulan: sp.get('bulan') ?? '', tahun: sp.get('tahun') ?? '' };
    const t = sp.get('tab');
    if (t === 'konten' || t === 'pic' || t === 'approver' || t === 'sosmed') setTab(t);
    setApplied(f); setDraft(f); load(f);
  }, [load]);
  useClockRefresh(() => load(applied));

  const rows = useMemo(() => {
    if (!data) return [];
    return data.konten.filter(k =>
      (!applied.tayang || k.status_tayang === applied.tayang) &&
      (!applied.tahapOver ||
        (applied.tahapOver === 'ada' ? k.tahap_over.length > 0 : applied.tahapOver === 'tidak' ? k.tahap_over.length === 0 : k.tahap_over.some(o => o.tahap === applied.tahapOver))) &&
      (!applied.pic || k.pics.includes(applied.pic)) &&
      (!applied.jenis || k.jenis_konten_nama === applied.jenis) &&
      (!applied.status || (applied.status === 'selesai') === SELESAI.includes(k.status))
    );
  }, [data, applied]);

  if (!data) return <p className="text-sm text-slate-400">Memuat...</p>;
  const count = (c: Tayang) => data.konten.filter(k => k.status_tayang === c).length;
  const picNames = [...new Set(data.konten.flatMap(k => k.pics))].sort();
  const jenisNames = [...new Set(data.konten.map(k => k.jenis_konten_nama).filter((v): v is string => !!v))].sort();
  const picRows = data.per_pic.filter(p => !applied.pic || p.nama === applied.pic);
  const tahunSekarang = Number(data.now.slice(0, 4));
  const tahunOpsi = Array.from({ length: 5 }, (_, i) => tahunSekarang - 2 + i);

  const namaTab: Record<Tab, string> = { konten: 'Per Konten', pic: 'Produksi', approver: 'Approval', sosmed: 'Publish' };

  /** Unduh Excel untuk tab yang sedang dibuka, sesuai filter yang sedang berlaku. */
  async function unduhTab() {
    const d = data!;
    const kode = (k: KontenMon) => formatKontenKode({ id: k.id, jenis_konten_nama: k.jenis_konten_nama, tanggal_tayang: k.tanggal_tayang });
    const kelebihan = (k: KontenMon) => (k.kelebihan_tayang_menit !== null
      ? (k.kelebihan_tayang_menit > 0 ? fmtDurasi(k.kelebihan_tayang_menit) : '-')
      : k.estimasi_kelebihan_menit ? `±${fmtDurasi(k.estimasi_kelebihan_menit)}` : '-');
    const tabelTab: Record<Tab, { head: string[]; rows: (string | number)[][] }> = {
      konten: {
        head: ['Konten', 'Kode', 'Jam Tayang', 'PIC', 'Tahap Sekarang', 'Revisi Minor', 'Revisi Major', 'Kelebihan Tayang', 'Status Tayang', 'Tahap Over'],
        rows: rows.map(k => [k.judul, kode(k), `${k.tanggal_tayang} ${fmtJam(k.jam_tayang)}`, k.pics.map(p => formatPicLabel(p)).join(', ') || '-', statusLabel(k.status),
          k.revisi_minor, k.revisi_major, kelebihan(k), CHIP[k.status_tayang].label, k.tahap_over.map(overText).join('; ') || '-']),
      },
      pic: {
        head: ['PIC', 'Total Task', 'On-progress', 'On-time', 'Over', 'Bobot Task Minor', 'Bobot Task Major', 'Revisi Minor', 'Revisi Major', 'Jumlah Pause', 'Total Menit Pause'],
        rows: picRows.map(p => [formatPicLabel(p.nama), p.total_task, p.on_progress, p.tepat_waktu, p.over, p.bobot_minor, p.bobot_major,
          p.revisi_minor, p.revisi_major, p.jumlah_pause, p.menit_pause]),
      },
      approver: {
        head: ['Approver', 'Peran', 'Keputusan', 'On-time', 'Over', 'Lebih Awal', 'Ditolak'],
        rows: d.per_approver.map(a => [a.nama, a.peran, a.keputusan, a.on_time, a.over, a.lebih_awal, a.reject]),
      },
      sosmed: {
        head: ['Staff', 'Total Upload', 'On-time', 'Over', 'Lebih Awal'],
        rows: d.per_uploader.map(u => [u.nama, u.total, u.on_time, u.over, u.lebih_awal]),
      },
    };
    await exportExcel({
      judul: `Monitoring SLA: ${namaTab[tab]}`, subjudul: periodeLabel,
      ...tabelTab[tab], berkas: `monitoring-sla-${namaTab[tab].toLowerCase().replace(' ', '-')}-${applied.tahun || 'semua'}-${applied.bulan || 'semua'}.xlsx`,
      sheet: namaTab[tab],
    });
  }

  function apply() { setApplied(draft); load(draft); }
  function reset() { setDraft(NO_FILTER); setApplied(NO_FILTER); load(NO_FILTER); }
  // kartu = pintasan ke filter Status Tayang; klik lagi untuk mencabut
  const pickCard = (c: '' | Tayang) => {
    const next = applied.tayang === c ? '' : c;
    setApplied({ ...applied, tayang: next });
    setDraft({ ...draft, tayang: next });
    setTab('konten');
  };
  const sla = applied.tayang;

  const periodeLabel = data.bulan && data.tahun ? `Periode ${BULAN[data.bulan - 1]} ${data.tahun}`
    : data.bulan ? `Bulan ${BULAN[data.bulan - 1]}`
    : data.tahun ? `Tahun ${data.tahun}`
    : 'Semua Periode';

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'konten', label: 'Per Konten', count: rows.length },
    { id: 'pic', label: 'Produksi', count: data.per_pic.length },
    { id: 'approver', label: 'Approval', count: data.per_approver.length },
    { id: 'sosmed', label: 'Publish', count: data.per_uploader.length },
  ];

  return (
    <div className="max-w-7xl space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-slate-900">Monitoring SLA</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Ketepatan waktu produksi, approval, dan upload pada konten yang sudah diplotting. Periode dihitung dari tanggal tayang. Waktu simulasi {fmtWib(simMs !== null ? new Date(simMs).toISOString() : data.now)}.
          </p>
        </div>
        <ExportButtons onExcel={unduhTab} />
      </div>

      <FilterCard title={`Filter — ${periodeLabel}${sla ? ` — ${CHIP[sla].label}` : ''}`} onApply={apply} onReset={reset}>
        <SelectField
          label="Bulan"
          value={draft.bulan}
          onChange={v => setDraft({ ...draft, bulan: v })}
          options={[{ value: '', label: 'Semua Bulan' }, ...BULAN.map((b, i) => ({ value: String(i + 1), label: b }))]}
        />
        <SelectField
          label="Tahun"
          value={draft.tahun}
          onChange={v => setDraft({ ...draft, tahun: v })}
          options={[{ value: '', label: 'Semua Tahun' }, ...tahunOpsi.map(y => ({ value: String(y), label: String(y) }))]}
        />
        {(tab === 'konten' || tab === 'pic') && (
          <SelectField
            label="PIC"
            value={draft.pic}
            onChange={v => setDraft({ ...draft, pic: v })}
            options={[{ value: '', label: 'Semua PIC' }, ...picNames.map(p => ({ value: p, label: formatPicLabel(p) }))]}
          />
        )}
        {tab === 'konten' && (
          <>
            <SelectField
              label="Jenis Konten"
              value={draft.jenis}
              onChange={v => setDraft({ ...draft, jenis: v })}
              options={[{ value: '', label: 'Semua Jenis' }, ...jenisNames.map(j => ({ value: j, label: j }))]}
            />
            <SelectField
              label="Status Tayang"
              value={draft.tayang}
              onChange={v => setDraft({ ...draft, tayang: v as Filter['tayang'] })}
              options={[{ value: '', label: 'Semua' }, ...(Object.keys(CHIP) as Tayang[]).map(t => ({ value: t, label: CHIP[t].label }))]}
            />
            <SelectField
              label="Tahap Over"
              value={draft.tahapOver}
              onChange={v => setDraft({ ...draft, tahapOver: v })}
              options={[
                { value: '', label: 'Semua' }, { value: 'ada', label: 'Ada tahap Over' }, { value: 'tidak', label: 'Tidak ada tahap Over' },
                ...TAHAP_OPSI.map(([v, l]) => ({ value: v, label: `Over di ${l}` })),
              ]}
            />
            <SelectField
              label="Status"
              value={draft.status}
              onChange={v => setDraft({ ...draft, status: v as Filter['status'] })}
              options={[{ value: '', label: 'Semua Status' }, { value: 'aktif', label: 'Sedang berjalan' }, { value: 'selesai', label: 'Selesai' }]}
            />
          </>
        )}
      </FilterCard>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Card label="Total Konten" value={data.konten.length} cls="text-slate-800" active={tab === 'konten' && sla === ''} onClick={() => pickCard('')} />
        <Card label="On-time" value={count('tepat_waktu')} cls="text-emerald-600" active={sla === 'tepat_waktu'} onClick={() => pickCard('tepat_waktu')} />
        <Card label="Over" value={count('terlambat')} cls="text-red-600" active={sla === 'terlambat'} onClick={() => pickCard('terlambat')} />
        <Card label="Diperkirakan Over tayang" value={count('diperkirakan_terlambat')} cls="text-amber-600" active={sla === 'diperkirakan_terlambat'} onClick={() => pickCard('diperkirakan_terlambat')} />
        <Card label="Berjalan" value={count('berjalan')} cls="text-blue-600" active={sla === 'berjalan'} onClick={() => pickCard('berjalan')} />
      </div>

      <PillTabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === 'konten' && (
        <Table
          head={['Konten', 'Jam Tayang', 'PIC', 'Tahap Sekarang', ['Revisi', ['Minor', 'Major']], 'Kelebihan Tayang', 'Status Tayang', 'Tahap Over']}
          cols={9}
          empty={rows.length === 0 ? (data.konten.length === 0 ? 'Belum ada konten ber-SLA pada periode ini. Konten masuk ke monitoring setelah diplot.' : 'Tidak ada konten yang cocok dengan filter.') : null}
        >
          {rows.map(k => (
            <tr key={k.id} onClick={() => router.push(`/konten/${k.id}`)} className="cursor-pointer hover:bg-slate-50 transition-colors">
              <td className="px-3 py-3 min-w-[220px]">
                <Link href={`/konten/${k.id}`} onClick={e => e.stopPropagation()} className="font-medium text-blue-600 hover:underline">{k.judul}</Link>
                <span className="block text-xs text-slate-400 font-mono">
                  {formatKontenKode({ id: k.id, jenis_konten_nama: k.jenis_konten_nama, tanggal_tayang: k.tanggal_tayang })}
                </span>
              </td>
              <td className="px-3 py-3 whitespace-nowrap text-slate-600">{k.tanggal_tayang} {fmtJam(k.jam_tayang)}</td>
              <td className="px-3 py-3 text-slate-600">{k.pics.map(p => formatPicLabel(p)).join(', ') || '-'}</td>
              <td className="px-3 py-3"><StatusBadge status={k.status} /></td>
              <td className={`px-3 py-3 text-center ${k.revisi_minor > 0 ? 'text-amber-600 font-semibold' : 'text-slate-400'}`}>{k.revisi_minor}</td>
              <td className={`px-3 py-3 text-center ${k.revisi_major > 0 ? 'text-red-600 font-semibold' : 'text-slate-400'}`}>{k.revisi_major}</td>
              <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                {k.kelebihan_tayang_menit !== null
                  ? (k.kelebihan_tayang_menit > 0 ? <span className="text-red-600 font-semibold">{fmtDurasi(k.kelebihan_tayang_menit)}</span> : '-')
                  : k.estimasi_kelebihan_menit
                    ? <span className="text-amber-700" title="Estimasi">±{fmtDurasi(k.estimasi_kelebihan_menit)}</span>
                    : '-'}
              </td>
              <td className="px-3 py-3"><SlaChip chip={k.status_tayang} /></td>
              <td className="px-3 py-3 text-xs">
                {k.tahap_over.length === 0
                  ? <span className="text-slate-400">-</span>
                  : (
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); setOverPopup(k); }}
                      title="Klik untuk melihat rincian"
                      className="text-red-700 font-semibold underline decoration-dotted cursor-pointer whitespace-nowrap"
                    >
                      {k.tahap_over.length} tahap
                    </button>
                  )}
              </td>
            </tr>
          ))}
        </Table>
      )}

      {tab === 'pic' && (
        <Table
          head={['PIC', 'Total Task', 'On-progress', 'On-time', 'Over', ['Bobot Task', ['Minor', 'Major']], ['Revisi', ['Minor', 'Major']], 'Jumlah Pause', 'Total Menit Pause', 'Aksi']}
          cols={12}
          empty={picRows.length === 0 ? 'Belum ada data pada periode ini.' : null}
        >
          {picRows.map(p => (
            <tr key={p.nama}>
              <td className="px-3 py-3 font-medium text-slate-800">{formatPicLabel(p.nama)}</td>
              <td className="px-3 py-3">{p.total_task}</td>
              <td className="px-3 py-3">{p.on_progress}</td>
              <td className="px-3 py-3 text-emerald-600 font-semibold">{p.tepat_waktu}</td>
              <td className="px-3 py-3 text-red-600 font-semibold"><AngkaTerlambat n={p.over} onClick={() => setTerlambatPopup({ title: `Over: ${formatPicLabel(p.nama)}`, items: p.terlambat })} /></td>
              <td className={`px-3 py-3 text-center ${p.bobot_minor > 0 ? 'text-slate-800 font-semibold' : 'text-slate-400'}`}>{p.bobot_minor}</td>
              <td className={`px-3 py-3 text-center ${p.bobot_major > 0 ? 'text-slate-800 font-semibold' : 'text-slate-400'}`}>{p.bobot_major}</td>
              <td className={`px-3 py-3 text-center ${p.revisi_minor > 0 ? 'text-amber-600 font-semibold' : 'text-slate-400'}`}>{p.revisi_minor}</td>
              <td className={`px-3 py-3 text-center ${p.revisi_major > 0 ? 'text-red-600 font-semibold' : 'text-slate-400'}`}>{p.revisi_major}</td>
              <td className="px-3 py-3 text-center">{p.jumlah_pause}</td>
              <td className="px-3 py-3 text-center">{p.menit_pause}</td>
              <td className="px-3 py-3 text-center"><AksiDetail jenis="produksi" nama={p.nama} filter={applied} tab="pic" /></td>
            </tr>
          ))}
        </Table>
      )}

      {tab === 'approver' && (
        <Table
          head={['Approver', 'Keputusan', 'On-time', 'Over', 'Lebih Awal', 'Ditolak', 'Aksi']}
          cols={7}
          empty={data.per_approver.length === 0 ? 'Belum ada keputusan approval pada periode ini.' : null}
        >
          {data.per_approver.map(a => (
            <tr key={a.nama}>
              <td className="px-3 py-3"><span className="font-medium text-slate-800">{a.nama}</span><span className="block text-xs text-slate-400">{a.peran}</span></td>
              <td className="px-3 py-3">{a.keputusan}</td>
              <td className="px-3 py-3 text-emerald-600 font-semibold">{a.on_time}</td>
              <td className="px-3 py-3 text-red-600 font-semibold"><AngkaTerlambat n={a.over} onClick={() => setTerlambatPopup({ title: `Over: ${a.nama}`, items: a.terlambat })} /></td>
              <td className="px-3 py-3" title="Diputuskan sebelum jadwal approval dibuka">{a.lebih_awal}</td>
              <td className="px-3 py-3">{a.reject}</td>
              <td className="px-3 py-3 text-center"><AksiDetail jenis="approval" nama={a.nama} filter={applied} tab="approver" /></td>
            </tr>
          ))}
        </Table>
      )}

      {tab === 'sosmed' && (
        <Table
          head={['Staff', 'Total Upload', 'On-time', 'Over', 'Lebih Awal', 'Aksi']}
          cols={6}
          empty={data.per_uploader.length === 0 ? 'Belum ada upload pada periode ini.' : null}
        >
          {data.per_uploader.map(u => (
            <tr key={u.nama}>
              <td className="px-3 py-3 font-medium text-slate-800">{u.nama}</td>
              <td className="px-3 py-3">{u.total}</td>
              <td className="px-3 py-3 text-emerald-600 font-semibold">{u.on_time}</td>
              <td className="px-3 py-3 text-red-600 font-semibold"><AngkaTerlambat n={u.over} onClick={() => setTerlambatPopup({ title: `Over: ${u.nama}`, items: u.terlambat })} /></td>
              <td className="px-3 py-3" title="Diunggah sebelum jadwal upload dibuka">{u.lebih_awal}</td>
              <td className="px-3 py-3 text-center"><AksiDetail jenis="publish" nama={u.nama} filter={applied} tab="sosmed" /></td>
            </tr>
          ))}
        </Table>
      )}

      {overPopup && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setOverPopup(null)}>
          <div role="dialog" aria-label="Tahap Over" className="bg-white rounded-xl shadow-xl w-full max-w-md max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100">
              <div className="min-w-0">
                <h2 className="font-semibold text-slate-800">Tahap Over ({overPopup.tahap_over.length})</h2>
                <p className="text-xs text-slate-400 truncate">{overPopup.judul} · <span className="font-mono">{formatKontenKode({ id: overPopup.id, jenis_konten_nama: overPopup.jenis_konten_nama, tanggal_tayang: overPopup.tanggal_tayang })}</span></p>
              </div>
              <button type="button" onClick={() => setOverPopup(null)} aria-label="Tutup" className="text-slate-400 hover:text-slate-700 text-xl leading-none cursor-pointer">×</button>
            </div>
            <ul className="divide-y divide-slate-100">
              {overPopup.tahap_over.map((o, i) => <li key={i} className="px-5 py-2.5 text-sm text-red-700 font-medium">{overText(o)}</li>)}
            </ul>
            <div className="px-5 py-3 border-t border-slate-100">
              <Link href={`/konten/${overPopup.id}`} className="text-sm text-blue-600 hover:underline">Buka detail konten →</Link>
            </div>
          </div>
        </div>
      )}

      {terlambatPopup && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={() => setTerlambatPopup(null)}>
          <div role="dialog" aria-label="Konten Over" className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-slate-100">
              <div className="min-w-0">
                <h2 className="font-semibold text-slate-800 truncate">{terlambatPopup.title}</h2>
                <p className="text-xs text-slate-400">{terlambatPopup.items.length} tahap Over. Klik konten untuk membuka detailnya.</p>
              </div>
              <button type="button" onClick={() => setTerlambatPopup(null)} aria-label="Tutup" className="text-slate-400 hover:text-slate-700 text-xl leading-none cursor-pointer">×</button>
            </div>
            <ul className="divide-y divide-slate-100">
              {terlambatPopup.items.map((o, i) => (
                <li key={i} className="px-5 py-3">
                  <Link href={`/konten/${o.konten_id}`} className="block">
                    <span className="block text-sm font-medium text-blue-600 hover:underline">{o.judul}</span>
                    <span className="block text-xs text-slate-400 font-mono">{formatKontenKode({ id: o.konten_id, jenis_konten_nama: o.jenis_konten_nama, tanggal_tayang: o.tanggal_tayang })}</span>
                    <span className="block text-xs text-red-700 font-semibold mt-0.5">{overText(o)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <p className="text-xs text-slate-400">
        Klik baris konten untuk melihat rincian tiap tahap. Kelebihan tayang dengan tanda ± adalah estimasi berjalan (perkiraan terburuk), bukan angka final.
      </p>
    </div>
  );
}
