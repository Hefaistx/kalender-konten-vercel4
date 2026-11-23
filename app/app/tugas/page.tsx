'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import StatusBadge from '../components/StatusBadge';
import { formatPicLabel, formatKontenKode, APPROVAL_ROLES, STAGE_BY_ROLE, USER_ROLES } from '@/lib/pic-utils';
import { fmtJam, fmtDurasi, diffMinutes, wibDateStr } from '@/lib/sla';
import { StatusTayangChip, type Tayang, type TahapTerlambat } from '../components/StatusTayang';
import { useClockRefresh } from '@/lib/use-clock-refresh';
import { useSimNow, useSimNowOr } from '@/lib/use-sim-now';
import { wibDayAsLocal } from '@/lib/sim-now';
import { RequestTypeBadge, RequestDetails, type PauseRequestItem, type RescheduleRequestItem, type RequestType } from './request-types';

const selCls = 'w-full border border-slate-300 rounded-lg px-3 py-2 pr-9 text-sm bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none';
const inpCls = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500';

type KontenItem = {
  id: number;
  judul: string;
  materi: string | null;
  tanggal_tayang: string;
  workflow_status: string;
  platform_nama: string | null;
  akun_nama: string | null;
  pic_name: string | null;
  jenis_konten_nama: string | null;
  tipe_konten_nama: string | null;
  tipe_lokasi: string | null;
  lokasi_kota: string | null;
  properti_nama: string | null;
  target_insight_nama: string | null;
  jam_tayang: string | null;
  current_attempt: number | null;
  tahap_aktif: { tahap: string; attempt: number; tersedia_at: string; batas_at: string | null; durasi_menit: number } | null;
  pause?: PauseRequestItem; // terisi bila baris ini permintaan Pause
  reschedule?: RescheduleRequestItem; // terisi bila baris ini permintaan Reschedule
};

type PauseApi = PauseRequestItem & { konten_id: number };
type RescheduleApi = RescheduleRequestItem & { konten_id: number };

const jenisBaris = (k: KontenItem): RequestType => (k.pause ? 'pause' : k.reschedule ? 'reschedule' : 'approval_konten');

type FilterState = {
  tanggalDari: string; tanggalSampai: string;
  akun: string; jenisKonten: string; kode: string;
};
const EMPTY_FILTER: FilterState = {
  tanggalDari: '', tanggalSampai: '',
  akun: '', jenisKonten: '', kode: '',
};

function buildPlatformStr(platform: string | null, tipe: string | null): string {
  if (!platform) return '-';
  const label = !tipe ? null
    : tipe === 'global' ? 'Global'
    : tipe === 'kota' ? 'Kota'
    : tipe === 'lokasi' ? 'Lokasi'
    : tipe === 'segmented' ? 'Segmented'
    : null;
  if (!label) return platform;
  return platform.split(', ').map(p => `${p} - ${label}`).join(', ');
}

const USER_MAP: Record<string, string> = USER_ROLES;

const ROLE_STATUSES: Record<string, string[]> = {
  head_multimedia: ['pending_head_multimedia'],
  head_dm: ['pending_head_dm'],
  manager_smbd: ['pending_manager_smbd'],
};

const ALL_PROSES_STATUSES = [
  'pending_head_multimedia', 'rejected_head_multimedia',
  'pending_head_dm', 'rejected_head_dm',
  'pending_manager_smbd', 'rejected_manager_smbd',
];

function buildLokasiStr(tipe: string | null, kota: string | null, properti_nama: string | null): string {
  if (!tipe) return '-';
  if (tipe === 'global') return 'Global';
  if (tipe === 'kota') return kota ?? 'Kota';
  if (tipe === 'lokasi') return properti_nama?.split(', ')[0] ?? '-';
  if (tipe === 'segmented') return properti_nama || kota || 'Segmented';
  return tipe;
}

function toLocalDateStr(s: string | null | undefined): string {
  if (!s) return '';
  const d = new Date(s);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ChevronDown() {
  return (
    <svg className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
    </svg>
  );
}

function DateRangePicker({ dari, sampai, onDariChange, onSampaiChange }: {
  dari: string; sampai: string;
  onDariChange: (v: string) => void; onSampaiChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const now = wibDayAsLocal(useSimNowOr());
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [hovered, setHovered] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const selecting = !!dari && !sampai;
  useEffect(() => {
    function handleOutside(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);
  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => {
    const d = new Date(viewYear, viewMonth, i + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })];
  function pickDate(ds: string) {
    if (!dari || (dari && sampai)) { onDariChange(ds); onSampaiChange(''); }
    else if (ds < dari) { onDariChange(ds); onSampaiChange(''); }
    else { onSampaiChange(ds); setOpen(false); }
  }
  function toggleOpen() {
    if (!open) { setViewYear(now.getFullYear()); setViewMonth(now.getMonth()); }
    setOpen(o => !o);
  }
  const label = dari ? (sampai ? `${dari} – ${sampai}` : `${dari} – ...`) : 'Pilih rentang tanggal';
  const MONTHS = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={toggleOpen}
        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-left text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500">
        {label}
      </button>
      {open && (
        <div className="absolute z-50 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl p-3 w-64">
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={() => { if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1); } else setViewMonth(m => m - 1); }} className="p-1 hover:bg-slate-100 rounded">‹</button>
            <span className="text-sm font-semibold">{MONTHS[viewMonth]} {viewYear}</span>
            <button type="button" onClick={() => { if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1); } else setViewMonth(m => m + 1); }} className="p-1 hover:bg-slate-100 rounded">›</button>
          </div>
          <div className="grid grid-cols-7 gap-0.5">
            {['M','S','S','R','K','J','S'].map((d, i) => <div key={i} className="text-center text-xs text-slate-400 font-medium py-0.5">{d}</div>)}
            {cells.map((ds, idx) => {
              const isFrom = ds === dari; const isTo = ds === sampai;
              const inRange = ds && dari && sampai ? ds > dari && ds < sampai : ds && dari && !sampai && hovered && ds > dari && ds < hovered ? true : false;
              return (
                <div key={idx} onClick={() => ds && pickDate(ds)}
                  onMouseEnter={() => selecting && ds && setHovered(ds)}
                  onMouseLeave={() => setHovered(null)}
                  className={`text-center text-xs py-1 rounded cursor-pointer select-none
                    ${!ds ? '' : isFrom || isTo ? 'bg-blue-600 text-white font-bold' : inRange ? 'bg-blue-100 text-blue-700' : 'hover:bg-slate-100 text-slate-700'}`}>
                  <div className="relative mt-0.5">{ds ? new Date(ds + 'T00:00').getDate() : ''}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function formatDateDMY(s: string | null | undefined) {
  if (!s) return '-';
  const d = new Date(s);
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}

const PAGE_SIZE_OPTIONS = [10, 20, 50];

export default function ApprovalPage() {
  const [list, setList] = useState<KontenItem[]>([]);
  const [pauseList, setPauseList] = useState<PauseApi[]>([]);
  const [pauseError, setPauseError] = useState('');
  const [reschedList, setReschedList] = useState<RescheduleApi[]>([]);
  const [role, setRole] = useState('');
  const [userId, setUserId] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [filterOpen, setFilterOpen] = useState(false);
  const [pendingFilter, setPendingFilter] = useState<FilterState>(EMPTY_FILTER);
  const [appliedFilter, setAppliedFilter] = useState<FilterState>(EMPTY_FILTER);
  const [allJenisKonten, setAllJenisKonten] = useState<string[]>([]);
  const [allAkun, setAllAkun] = useState<string[]>([]);
  const [approvalTab, setApprovalTab] = useState<'tugas-saya' | 'semua-proses'>('tugas-saya');
  const simMs = useSimNow();
  const nowIso = simMs !== null ? new Date(simMs).toISOString() : '';
  const [tayangMap, setTayangMap] = useState<Record<number, { status_tayang: Tayang; tahap_over: TahapTerlambat[] }>>({});

  function loadData(uid: string) {
    setUserId(uid);
    setRole(USER_MAP[uid] ?? '');
    fetch('/api/konten').then(r => r.json()).then(setList);
    fetch('/api/pause', { cache: 'no-store' }).then(r => (r.ok ? r.json() : [])).then(setPauseList).catch(() => setPauseList([]));
    fetch('/api/reschedule', { cache: 'no-store' }).then(r => (r.ok ? r.json() : [])).then(setReschedList).catch(() => setReschedList([]));
    fetch('/api/sla/monitoring', { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then((m: { konten: { id: number; status_tayang: Tayang; tahap_over: TahapTerlambat[] }[] } | null) => {
        if (m) setTayangMap(Object.fromEntries(m.konten.map(x => [x.id, { status_tayang: x.status_tayang, tahap_over: x.tahap_over }])));
      })
      .catch(() => {});
  }

  useEffect(() => {
    const uid = localStorage.getItem('active_user_id') ?? '';
    loadData(uid);
    fetch('/api/master/jenis-konten').then(r => r.ok ? r.json() : []).then((d: { nama: string }[]) => setAllJenisKonten(d.map(j => j.nama))).catch(console.error);
    fetch('/api/master/akun').then(r => r.ok ? r.json() : []).then((d: { nama: string }[]) => setAllAkun(d.map(a => a.nama))).catch(console.error);
    function handler() {
      const uid2 = localStorage.getItem('active_user_id') ?? '';
      loadData(uid2);
    }
    window.addEventListener('user-changed', handler);
    return () => window.removeEventListener('user-changed', handler);
  }, []);


  useClockRefresh(() => loadData(localStorage.getItem('active_user_id') ?? ''));

  const validStatuses = approvalTab === 'semua-proses' ? ALL_PROSES_STATUSES : (ROLE_STATUSES[role] ?? []);
  const safeList = Array.isArray(list) ? list : [];
  const kontenTasks = safeList.filter(k => validStatuses.includes(k.workflow_status));
  // Permintaan Pause: Head Multimedia melihat tahap 1, Manager BDSM tahap 2; "Semua Proses" melihat semuanya.
  const pauseStageStatus = role === 'head_multimedia' ? 'pending_head_multimedia' : role === 'manager_smbd' ? 'pending_manager_smbd' : '';
  const pauseTasks: KontenItem[] = (Array.isArray(pauseList) ? pauseList : [])
    .filter(p => approvalTab === 'semua-proses' || p.status === pauseStageStatus)
    .flatMap(p => {
      const k = safeList.find(x => x.id === p.konten_id);
      return k ? [{ ...k, pause: p }] : [];
    });
  // Permintaan Reschedule: satu tahap, hanya Manager BDSM yang memutuskan; "Semua Proses" melihat semuanya.
  const reschedTasks: KontenItem[] = (Array.isArray(reschedList) ? reschedList : [])
    .filter(() => approvalTab === 'semua-proses' || role === 'manager_smbd')
    .flatMap(r => {
      const k = safeList.find(x => x.id === r.konten_id);
      return k ? [{ ...k, reschedule: r }] : [];
    });
  const displayTasks = [...reschedTasks, ...pauseTasks, ...kontenTasks];

  async function keputusanReschedule(reschedId: number, action: 'approve' | 'reject') {
    let alasan = '';
    if (action === 'reject') {
      alasan = window.prompt('Alasan menolak Reschedule (opsional):') ?? '';
    }
    setPauseError('');
    const res = await fetch(`/api/reschedule/${reschedId}/keputusan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, alasan, user_id: userId }),
    });
    if (!res.ok) setPauseError((await res.json()).error ?? 'Gagal menyimpan keputusan');
    loadData(userId);
  }

  async function keputusanPause(pauseId: number, action: 'approve' | 'reject') {
    let alasan = '';
    if (action === 'reject') {
      alasan = window.prompt('Alasan menolak Pause (opsional):') ?? '';
    }
    setPauseError('');
    const res = await fetch(`/api/pause/${pauseId}/keputusan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, alasan, user_id: userId }),
    });
    if (!res.ok) setPauseError((await res.json()).error ?? 'Gagal menyimpan keputusan');
    loadData(userId);
  }

  const filteredTasks = displayTasks.filter(k => {
    const f = appliedFilter;
    if (f.tanggalDari && toLocalDateStr(k.tanggal_tayang) < f.tanggalDari) return false;
    if (f.tanggalSampai && toLocalDateStr(k.tanggal_tayang) > f.tanggalSampai) return false;
    if (f.akun && k.akun_nama !== f.akun) return false;
    if (f.jenisKonten && k.jenis_konten_nama !== f.jenisKonten) return false;
    if (f.kode && !formatKontenKode(k).toLowerCase().includes(f.kode.toLowerCase())) return false;
    return true;
  });

  const activeFilterCount = Object.values(appliedFilter).filter(Boolean).length;

  const countByAkun = displayTasks.reduce<Record<string, number>>((acc, k) => {
    const key = k.akun_nama ?? '—'; acc[key] = (acc[key] ?? 0) + 1; return acc;
  }, {});
  const byAkun = allAkun.length > 0
    ? allAkun.map(nama => [nama, countByAkun[nama] ?? 0] as [string, number])
    : Object.entries(countByAkun).sort((a, b) => b[1] - a[1]);

  const countByJenis = displayTasks.reduce<Record<string, number>>((acc, k) => {
    const key = k.jenis_konten_nama ?? '—'; acc[key] = (acc[key] ?? 0) + 1; return acc;
  }, {});
  const byJenis = allJenisKonten.length > 0
    ? allJenisKonten.map(nama => [nama, countByJenis[nama] ?? 0] as [string, number])
    : Object.entries(countByJenis).sort((a, b) => b[1] - a[1]);

  const totalPages = Math.ceil(filteredTasks.length / pageSize);
  const safePage = Math.min(currentPage, Math.max(1, totalPages));
  const pagedTasks = filteredTasks.slice((safePage - 1) * pageSize, safePage * pageSize);

  if (!userId) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[40vh] text-center">
        <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center mb-3">
          <svg className="w-6 h-6 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
        </div>
        <p className="font-semibold text-slate-700">Belum login</p>
        <p className="text-sm text-slate-400 mt-1">Pilih user lewat sidebar terlebih dahulu.</p>
      </div>
    );
  }

  if (!APPROVAL_ROLES.includes(role)) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[40vh] text-center">
        <div className="w-12 h-12 bg-amber-100 rounded-full flex items-center justify-center mb-3">
          <svg className="w-6 h-6 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <p className="font-semibold text-slate-700">Akses Ditolak</p>
        <p className="text-sm text-slate-400 mt-1">Halaman ini hanya untuk Head Multimedia, Head Digital Marketing, dan Manager BDSM.</p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Approval{STAGE_BY_ROLE[role] ? ` · ${STAGE_BY_ROLE[role].label}` : ''}</h1>
        <p className="text-sm text-slate-400 mt-0.5">
          {approvalTab === 'semua-proses'
            ? `${displayTasks.length} konten sedang berjalan di semua tahap approval`
            : displayTasks.length > 0
              ? `${displayTasks.length} konten menunggu approval`
              : 'Tidak ada konten menunggu approval'}
        </p>
      </div>

      {pauseError && <p className="mb-4 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{pauseError}</p>}

      {/* Tab: Tugas Saya / Semua Proses */}
      <div className="flex gap-1.5 mb-5">
        <button
          onClick={() => { setApprovalTab('tugas-saya'); setCurrentPage(1); }}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
            approvalTab === 'tugas-saya' ? 'bg-blue-600 text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-600 hover:border-blue-300 hover:text-slate-800'
          }`}
        >
          Tugas Saya
        </button>
        <button
          onClick={() => { setApprovalTab('semua-proses'); setCurrentPage(1); }}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
            approvalTab === 'semua-proses' ? 'bg-blue-600 text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-600 hover:border-blue-300 hover:text-slate-800'
          }`}
        >
          Semua Proses
        </button>
      </div>

      {/* Filter accordion */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm mb-5">
        <button
          onClick={() => setFilterOpen(o => !o)}
          className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 rounded-xl transition-colors"
        >
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V19l-4 2v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white text-xs font-bold">{activeFilterCount}</span>
            )}
          </div>
          <svg className={`w-4 h-4 text-slate-400 transition-transform ${filterOpen ? 'rotate-45' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
        </button>
        {filterOpen && (
          <div className="border-t border-slate-200 p-4">
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 mb-4">
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1.5">Akun</p>
                <div className="relative">
                  <select className={selCls} value={pendingFilter.akun} onChange={e => setPendingFilter(f => ({ ...f, akun: e.target.value }))}>
                    <option value="">Semua</option>
                    {allAkun.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                  <ChevronDown />
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1.5">Jenis Konten</p>
                <div className="relative">
                  <select className={selCls} value={pendingFilter.jenisKonten} onChange={e => setPendingFilter(f => ({ ...f, jenisKonten: e.target.value }))}>
                    <option value="">Semua</option>
                    {allJenisKonten.map(j => <option key={j} value={j}>{j}</option>)}
                  </select>
                  <ChevronDown />
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1.5">Kode</p>
                <input type="text" className={inpCls} placeholder="Cari kode..."
                  value={pendingFilter.kode} onChange={e => setPendingFilter(f => ({ ...f, kode: e.target.value }))} />
              </div>
              <div className="col-span-2">
                <p className="text-xs font-medium text-slate-500 mb-1.5">Range Tanggal Tayang</p>
                <DateRangePicker
                  dari={pendingFilter.tanggalDari} sampai={pendingFilter.tanggalSampai}
                  onDariChange={v => setPendingFilter(f => ({ ...f, tanggalDari: v }))}
                  onSampaiChange={v => setPendingFilter(f => ({ ...f, tanggalSampai: v }))}
                />
              </div>
            </div>
            <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
              <button onClick={() => { setAppliedFilter(pendingFilter); setCurrentPage(1); }}
                className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors">
                Terapkan
              </button>
              <button onClick={() => { setPendingFilter(EMPTY_FILTER); setAppliedFilter(EMPTY_FILTER); setCurrentPage(1); }}
                className="px-4 py-2 text-sm font-semibold bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors">
                Reset
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Summary */}
      {displayTasks.length > 0 && (
        <div className="mb-5 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <p className="text-sm font-semibold text-slate-700 mb-3">Summary:</p>
          <div className="flex flex-wrap gap-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-slate-700 text-white font-medium">
              Semua <span className="font-bold">({displayTasks.length})</span>
            </span>
            <span className="w-px bg-slate-200 self-stretch shrink-0" />
            {byAkun.map(([akun, count]) => (
              <span key={akun} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-slate-100 text-slate-700 font-medium">
                {akun} <span className="font-bold text-slate-900">({count})</span>
              </span>
            ))}
            <span className="w-px bg-slate-200 self-stretch shrink-0" />
            {byJenis.map(([jenis, count]) => (
              <span key={jenis} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-blue-50 text-blue-700 font-medium border border-blue-100">
                {jenis} <span className="font-bold text-blue-900">({count})</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {displayTasks.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[30vh] text-center bg-white border border-slate-200 rounded-xl p-8">
          <div className="w-12 h-12 bg-emerald-100 rounded-full flex items-center justify-center mb-3">
            <svg className="w-6 h-6 text-emerald-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <p className="font-semibold text-slate-700">Semua beres!</p>
          <p className="text-sm text-slate-400 mt-1">
            {approvalTab === 'semua-proses' ? 'Tidak ada konten yang sedang berjalan di proses approval.' : 'Tidak ada konten yang menunggu review saat ini.'}
          </p>
        </div>
      ) : (
        <>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-left">
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider w-10">No.</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Jenis Permintaan</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Kode</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Jam Tayang</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Akun</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Platform</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Konten</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Jenis Konten</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">PIC</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Lokasi</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Target Insight</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Batas Approval</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Sisa Waktu</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Status Tayang</th>
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Detail Permintaan</th>
                {approvalTab === 'semua-proses' && (
                  <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Status</th>
                )}
                <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedTasks.map((k, idx) => (
                <tr key={`${k.id}-${jenisBaris(k)}-${k.pause?.id ?? k.reschedule?.id ?? 'a'}`} className="hover:bg-slate-50 transition-colors">
                  <td className="px-4 py-3.5 text-slate-400 text-xs">{(safePage - 1) * pageSize + idx + 1}</td>
                  <td className="px-4 py-3.5"><RequestTypeBadge type={jenisBaris(k)} /></td>
                  <td className="px-4 py-3.5 text-slate-400 text-xs font-mono whitespace-nowrap">
                    {formatKontenKode(k)}
                    {(k.current_attempt ?? 1) > 1 && (
                      <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-100 text-red-700 font-sans">Revisi ke-{(k.current_attempt ?? 1) - 1}</span>
                    )}
                    {(tayangMap[k.id]?.tahap_over ?? []).filter(o => o.tahap === 'produksi' || o.tahap === 'revisi').map((o, i) => (
                      <span key={i} className="mt-1 flex w-fit items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 font-sans whitespace-nowrap">
                        {o.tahap === 'produksi' ? 'Produksi' : 'Revisi'} Over {fmtDurasi(o.over_menit)}
                      </span>
                    ))}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                    {formatDateDMY(k.tanggal_tayang)}
                    {k.jam_tayang && <span className="block text-xs font-semibold text-blue-600">{fmtJam(k.jam_tayang)} WIB</span>}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600 max-w-[120px] truncate">{k.akun_nama ?? '-'}</td>
                  <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">{buildPlatformStr(k.platform_nama, k.tipe_lokasi)}</td>
                  <td className="px-4 py-3.5 text-slate-600 max-w-[110px] truncate">{k.tipe_konten_nama ?? '-'}</td>
                  <td className="px-4 py-3.5 text-slate-600 max-w-[120px] truncate">{k.jenis_konten_nama ?? '-'}</td>
                  <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">{formatPicLabel(k.pic_name)}</td>
                  <td className="px-4 py-3.5 text-slate-600 max-w-[120px] truncate">{buildLokasiStr(k.tipe_lokasi, k.lokasi_kota, k.properti_nama)}</td>
                  <td className="px-4 py-3.5 text-slate-600 max-w-[130px] truncate">{k.target_insight_nama ?? '-'}</td>
                  <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap tabular-nums">{k.tahap_aktif?.batas_at && !k.pause && !k.reschedule ? (
                    <>
                      {fmtJam(k.tahap_aktif.batas_at)}
                      <span className="block text-xs text-slate-400">{wibDateStr(new Date(k.tahap_aktif.batas_at)).split('-').reverse().join('-')}</span>
                    </>
                  ) : '-'}</td>
                  <td className="px-4 py-3.5 whitespace-nowrap tabular-nums">
                    {(() => {
                      if (!k.tahap_aktif?.batas_at || !nowIso || k.pause || k.reschedule) return <span className="text-slate-400">-</span>;
                      const sisa = diffMinutes(new Date(k.tahap_aktif.batas_at), new Date(nowIso));
                      return sisa >= 0
                        ? <span className={sisa <= 5 ? 'text-amber-600 font-semibold' : 'text-slate-600'}>{fmtDurasi(sisa)}</span>
                        : <span className="text-red-600 font-semibold">Over {fmtDurasi(-sisa)}</span>;
                    })()}
                  </td>
                  <td className="px-4 py-3.5">
                    {tayangMap[k.id] ? <StatusTayangChip chip={tayangMap[k.id].status_tayang} /> : <span className="text-slate-400">-</span>}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600"><RequestDetails type={jenisBaris(k)} item={k.pause ?? k.reschedule ?? k} /></td>
                  {approvalTab === 'semua-proses' && (
                    <td className="px-4 py-3.5"><StatusBadge status={k.workflow_status} /></td>
                  )}
                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    {k.reschedule && role === 'manager_smbd' && (
                      <>
                        <button onClick={() => keputusanReschedule(k.reschedule!.id, 'approve')}
                          className="mr-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer">Setujui</button>
                        <button onClick={() => keputusanReschedule(k.reschedule!.id, 'reject')}
                          className="mr-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 transition-colors cursor-pointer">Tolak</button>
                      </>
                    )}
                    {k.pause && k.pause.status === pauseStageStatus && (
                      <>
                        <button onClick={() => keputusanPause(k.pause!.id, 'approve')}
                          className="mr-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer">Setujui</button>
                        <button onClick={() => keputusanPause(k.pause!.id, 'reject')}
                          className="mr-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 transition-colors cursor-pointer">Tolak</button>
                      </>
                    )}
                    <Link
                      href={`/konten/${k.id}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 transition-colors"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                      Detail
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {displayTasks.length > 0 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <p className="text-sm text-slate-400">
                Halaman <span className="font-medium text-slate-700">{safePage}</span> dari{' '}
                <span className="font-medium text-slate-700">{totalPages}</span>
              </p>
              <span className="text-slate-300">·</span>
              <div className="flex items-center gap-1.5">
                <span className="text-sm text-slate-400">Tampilkan</span>
                <select
                  value={pageSize}
                  onChange={e => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
                  className="text-sm border border-slate-200 rounded-lg px-2 py-1 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
                >
                  {PAGE_SIZE_OPTIONS.map(n => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
                <span className="text-sm text-slate-400">per halaman</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="w-8 h-8 flex items-center justify-center border border-slate-200 rounded-lg bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
              </button>
              {totalPages <= 7 ? (
                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                    <button
                      key={p}
                      onClick={() => setCurrentPage(p)}
                      className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                        p === safePage ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="text-sm text-slate-600 px-1">{safePage} / {totalPages}</span>
              )}
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                className="w-8 h-8 flex items-center justify-center border border-slate-200 rounded-lg bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
              </button>
            </div>
          </div>
        )}
        </>
      )}

    </div>
  );
}
