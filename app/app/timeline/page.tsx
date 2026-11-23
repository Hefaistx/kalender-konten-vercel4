'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { formatPicLabel } from '@/lib/pic-utils';
import { TAHAP_LABEL, TahapKode, WORK_END, WORK_START, fmtJam, fmtWib, toWib, wibDateStr } from '@/lib/sla';
import { useClockRefresh } from '@/lib/use-clock-refresh';
import { useSimNow } from '@/lib/use-sim-now';
import { DateField, FilterCard, PillTabs, SelectField } from '../components/FilterCard';

type Block = { konten_id: number; judul: string; tahap: TahapKode; attempt: number; mulai: string; selesai: string; state: 'rencana' | 'berjalan' | 'selesai'; bentrok: boolean; over_menit: number; akhir_aktual: string | null };
type Lane = { key: string; label: string; kind: 'pic' | 'approver' | 'sosmed'; blocks: Block[] };
type Data = { date: string; now: string; lanes: Lane[]; pics: string[] };
type Tab = 'semua' | 'multimedia' | 'sosmed' | 'approval';
type Filter = { pic: string; approver: string; tampil: '' | 'bentrok' };

const TABS: { id: Tab; label: string; kinds: Lane['kind'][] }[] = [
  { id: 'semua', label: 'Semua', kinds: ['pic', 'approver', 'sosmed'] },
  { id: 'multimedia', label: 'Staff Multimedia', kinds: ['pic'] },
  { id: 'sosmed', label: 'Staff Sosmed', kinds: ['sosmed'] },
  { id: 'approval', label: 'Approval', kinds: ['approver'] },
];
const KIND_LABEL: Record<Lane['kind'], string> = { pic: 'Staff Multimedia', approver: 'Approver', sosmed: 'Staff Sosmed' };
const NO_FILTER: Filter = { pic: '', approver: '', tampil: '' };


const FROM_H = 6;
const TO_H = 22;
const SPAN = (TO_H - FROM_H) * 60;

const COLOR: Record<TahapKode, string> = {
  produksi: 'bg-blue-500',
  revisi: 'bg-red-500',
  head_multimedia: 'bg-amber-500',
  head_dm: 'bg-orange-500',
  manager_smbd: 'bg-rose-500',
  unggah: 'bg-violet-500',
};

function addDays(date: string, n: number): string {
  const d = toWib(date, '12:00');
  d.setUTCDate(d.getUTCDate() + n);
  return wibDateStr(d);
}

const fmtTanggal = (d: string) => d.split('-').reverse().join('-');

/** Susun blok ke sub-baris agar blok yang tumpang tindih tidak menutupi satu sama lain. */
function pack(blocks: Block[]): Block[][] {
  const rows: Block[][] = [];
  for (const b of blocks) {
    const row = rows.find(r => new Date(r[r.length - 1].selesai) <= new Date(b.mulai));
    if (row) row.push(b); else rows.push([b]);
  }
  return rows;
}

export default function TimelinePage() {
  const [date, setDate] = useState(''); // tanggal yang diterapkan; kosong = hari ini menurut jam simulasi
  const [data, setData] = useState<Data | null>(null);
  const simMs = useSimNow();
  const [tab, setTab] = useState<Tab>('semua');
  const [applied, setApplied] = useState<Filter>(NO_FILTER);
  const [draftDate, setDraftDate] = useState('');
  const [draft, setDraft] = useState<Filter>(NO_FILTER);

  const load = useCallback(async (d?: string) => {
    const res = await fetch(`/api/sla/timeline${d ? `?date=${d}` : ''}`, { cache: 'no-store' });
    if (res.ok) setData(await res.json());
  }, []);

  useEffect(() => { load(); }, [load]);
  useClockRefresh(() => load(date || undefined));

  function apply() {
    setDate(draftDate);
    setApplied(draft);
    load(draftDate || undefined);
  }
  function reset() {
    setDate('');
    setDraftDate('');
    setDraft(NO_FILTER);
    setApplied(NO_FILTER);
    load();
  }

  if (!data) return <p className="text-sm text-slate-400">Memuat...</p>;
  const day = data.date;
  const nowIso = simMs !== null ? new Date(simMs).toISOString() : data.now;
  const today = wibDateStr(new Date(nowIso));
  const t0 = toWib(day, `${String(FROM_H).padStart(2, '0')}:00`).getTime();
  const pct = (iso: string | number) => Math.min(100, Math.max(0, ((new Date(iso).getTime() - t0) / 60_000 / SPAN) * 100));
  const hours = Array.from({ length: TO_H - FROM_H + 1 }, (_, i) => FROM_H + i);
  const nowPct = today === day ? pct(nowIso) : null;
  const bentrokCount = data.lanes.reduce((n, l) => n + l.blocks.filter(b => b.bentrok).length, 0);
  const hariLabel = day === today ? ' (hari ini)' : day === addDays(today, -1) ? ' (kemarin)' : day === addDays(today, 1) ? ' (besok)' : '';

  const kinds = TABS.find(t => t.id === tab)!.kinds;
  const showPicFilter = kinds.includes('pic');
  const showApproverFilter = kinds.includes('approver');
  const hanyaBentrok = applied.tampil === 'bentrok';

  // PIC terpilih selalu ditampilkan, juga bila tidak punya jadwal pada hari itu
  const lanesAll: Lane[] = [...data.lanes];
  if (applied.pic && !lanesAll.some(l => l.key === `pic:${applied.pic}`)) lanesAll.push({ key: `pic:${applied.pic}`, label: applied.pic, kind: 'pic', blocks: [] });
  const lanes = lanesAll
    .filter(l => kinds.includes(l.kind))
    .filter(l => l.kind !== 'pic' || !applied.pic || l.label === applied.pic)
    .filter(l => l.kind !== 'approver' || !applied.approver || l.key === applied.approver)
    .map(l => (hanyaBentrok ? { ...l, blocks: l.blocks.filter(b => b.bentrok) } : l))
    .filter(l => !hanyaBentrok || l.blocks.length > 0);
  const countOf = (ks: Lane['kind'][]) => data.lanes.filter(l => ks.includes(l.kind)).length;

  return (
    <div className="max-w-7xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Timeline Produksi dan Approval</h1>
        <p className="text-sm text-slate-400 mt-0.5">Blok waktu produksi per PIC dan approval per tahap. Blok yang bertumpuk pada satu baris adalah bentrok (peringatan, tidak diblok). Waktu simulasi {fmtWib(nowIso)}.</p>
      </div>

      <FilterCard title={`Filter — Tanggal ${fmtTanggal(day)}${hariLabel}`} onApply={apply} onReset={reset}>
        <div>
          <DateField label="Tanggal" value={draftDate || day} onChange={setDraftDate} />
          <div className="flex gap-3 mt-1.5 text-xs">
            <button type="button" onClick={() => setDraftDate(addDays(today, -1))} className="text-blue-600 hover:underline cursor-pointer">Kemarin</button>
            <button type="button" onClick={() => setDraftDate(today)} className="text-blue-600 hover:underline cursor-pointer">Hari ini</button>
            <button type="button" onClick={() => setDraftDate(addDays(today, 1))} className="text-blue-600 hover:underline cursor-pointer">Besok</button>
          </div>
        </div>
        {showPicFilter && (
          <SelectField
            label="PIC"
            value={draft.pic}
            onChange={v => setDraft({ ...draft, pic: v })}
            options={[{ value: '', label: 'Semua PIC' }, ...data.pics.map(p => ({ value: p, label: formatPicLabel(p) }))]}
          />
        )}
        {showApproverFilter && (
          <SelectField
            label="Approver"
            value={draft.approver}
            onChange={v => setDraft({ ...draft, approver: v })}
            options={[{ value: '', label: 'Semua Approver' }, ...(['head_multimedia', 'head_dm', 'manager_smbd'] as TahapKode[]).map(t => ({ value: `tahap:${t}`, label: TAHAP_LABEL[t] }))]}
          />
        )}
        <SelectField
          label="Tampilkan"
          value={draft.tampil}
          onChange={v => setDraft({ ...draft, tampil: v as Filter['tampil'] })}
          options={[{ value: '', label: 'Semua blok' }, { value: 'bentrok', label: 'Hanya blok bentrok' }]}
        />
      </FilterCard>

      <PillTabs tabs={TABS.map(t => ({ id: t.id, label: t.label, count: countOf(t.kinds) }))} value={tab} onChange={setTab} />

      <div className="flex flex-wrap gap-3 text-xs text-slate-600">
        {(['produksi', 'revisi', 'head_multimedia', 'head_dm', 'manager_smbd', 'unggah'] as TahapKode[]).map(t => (
          <span key={t} className="inline-flex items-center gap-1.5"><span className={`w-3 h-3 rounded ${COLOR[t]}`} />{TAHAP_LABEL[t]}</span>
        ))}
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded border-2 border-red-600" />Bentrok</span>
        {bentrokCount > 0 && <span className="font-semibold text-red-600">{bentrokCount} blok bentrok</span>}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
        <div className="min-w-[900px]">
          <div className="flex border-b border-slate-200">
            <div className="w-44 shrink-0 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-slate-400">Pelaku</div>
            <div className="relative flex-1 h-8">
              {hours.map(h => (
                <span key={h} className="absolute top-2 text-[11px] text-slate-400 -translate-x-1/2" style={{ left: `${((h - FROM_H) * 60 / SPAN) * 100}%` }}>
                  {String(h).padStart(2, '0')}:00
                </span>
              ))}
            </div>
          </div>

          {lanes.map(l => {
            const rows = pack(l.blocks);
            const h = Math.max(1, rows.length) * 34 + 10;
            return (
              <div key={l.key} className="flex border-b border-slate-100 last:border-0">
                <div className="w-44 shrink-0 px-4 py-3 text-sm font-medium text-slate-700">
                  {l.kind === 'pic' ? formatPicLabel(l.label) : l.label}
                  <span className="block text-[11px] font-normal text-slate-400">{KIND_LABEL[l.kind]}</span>
                </div>
                <div className="relative flex-1" style={{ height: h }}>
                  {l.blocks.length === 0 && (
                    <span className="absolute inset-0 z-10 flex items-center pl-3 text-[11px] text-slate-400 pointer-events-none">Tidak ada jadwal pada hari ini</span>
                  )}
                  <div className="absolute top-0 bottom-0 bg-emerald-50/70" style={{ left: `${pct(toWib(day, WORK_START).getTime())}%`, width: `${pct(toWib(day, WORK_END).getTime()) - pct(toWib(day, WORK_START).getTime())}%` }} />
                  {hours.map(hr => (
                    <div key={hr} className="absolute top-0 bottom-0 border-l border-slate-100" style={{ left: `${((hr - FROM_H) * 60 / SPAN) * 100}%` }} />
                  ))}
                  {rows.map((row, ri) => row.map(b => (
                    <Link
                      key={`${b.konten_id}-${b.tahap}-${b.attempt}`}
                      href={`/konten/${b.konten_id}`}
                      title={`${b.judul}\n${TAHAP_LABEL[b.tahap]}${b.attempt > 1 ? ` (percobaan ${b.attempt})` : ''}\n${fmtJam(b.mulai)} - ${fmtJam(b.selesai)}${b.bentrok ? '\nBENTROK' : ''}${b.over_menit > 0 ? `\nTERLAMBAT ${b.over_menit} menit` : ''}`}
                      className={`absolute rounded-md text-[11px] text-white px-1.5 flex items-center overflow-hidden whitespace-nowrap ${COLOR[b.tahap]} ${b.state === 'selesai' ? 'opacity-50' : ''} ${b.bentrok ? 'ring-2 ring-red-600 ring-offset-1' : ''}`}
                      style={{ left: `${pct(b.mulai)}%`, width: `${Math.max(pct(b.selesai) - pct(b.mulai), 1.2)}%`, top: 5 + ri * 34, height: 28 }}
                    >
                      {b.judul}
                    </Link>
                  )))}
                  {nowPct !== null && <div className="absolute top-0 bottom-0 border-l-2 border-amber-500" style={{ left: `${nowPct}%` }} title="Waktu simulasi" />}
                </div>
              </div>
            );
          })}
          {lanes.length === 0 && <p className="px-5 py-10 text-center text-sm text-slate-400">Tidak ada blok yang cocok dengan tab dan filter pada tanggal ini.</p>}
        </div>
      </div>
      <p className="text-xs text-slate-400">Area hijau = jam kerja {WORK_START}-{WORK_END}. Garis kuning = waktu simulasi. Blok pudar = tahap sudah selesai.</p>
    </div>
  );
}
