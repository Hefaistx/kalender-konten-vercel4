'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import StatusBadge, { BADGE_DASAR } from '../components/StatusBadge';
import { TAHAP_LABEL, TahapKode, diffMinutes, fmtDurasi, fmtJam, peringatanMulaiAwal, unggahMulai, wibDateStr } from '@/lib/sla';
import { useClockRefresh } from '@/lib/use-clock-refresh';
import { useSimNow, useSimNowOr } from '@/lib/use-sim-now';
import { wibDayAsLocal } from '@/lib/sim-now';
import { formatPicLabel, PIC_JABATAN, APPROVAL_ROLES, USER_ROLES, isPicOf, splitPicNames, canSubmitLink, canEditKonten, canDeleteKonten, isRejectedStatus, isPendingApprovalStatus } from '@/lib/pic-utils';
import ExportButtons from '../components/ExportButtons';
import PauseModal from '../components/PauseModal';
import { useDialog } from '../components/useDialog';
import RescheduleForm from './[id]/reschedule-form';
import { tampilAjukanPause, tampilAjukanReschedule, tampilResume } from '@/lib/konten-aksi';
import { unduhExcel } from '@/lib/export-excel';
import { KONTEN_EXPORT_HEAD, buildKontenExportRows, buildLokasi, buildPlatformStr, formatDateDMY, formatKontenId, jamMulaiApprovalManager } from '@/lib/konten-export';
import { StatusTayangChip, type Tayang } from '../components/StatusTayang';
import LokasiFilterPicker, { type LokasiFilterState, EMPTY_LOKASI_FILTER } from '../components/LokasiFilterPicker';

type Konten = {
  id: number;
  judul: string;
  tanggal_tayang: string;
  tanggal_produksi: string | null;
  plotted_at: string | null;
  kategori?: string;
  sedang_pause?: boolean;
  pause_terbuka?: boolean;
  pause_sisa_menit?: number | null; // sisa waktu yang dibekukan selama konten dijeda
  reschedule_terbuka?: boolean;
  bobot: string | null;
  produksi_durasi_menit: number | null;
  produksi_rencana: { rencana_mulai: string | null; rencana_selesai: string | null } | null;
  tahap_aktif: { tahap: string; attempt: number; tersedia_at: string; batas_at: string | null; durasi_menit: number; rencana_mulai: string | null } | null;
  jam_tayang: string | null;
  jam_manager: string | null;
  perlu_plot_ulang: boolean | null;
  workflow_status: string;
  pic_name: string | null;
  platform_nama: string | null;
  platform_id: number;
  jenis_konten_nama: string | null;
  tipe_konten_nama: string | null;
  akun_nama: string | null;
  tipe_lokasi: string | null;
  lokasi_kota: string | null;
  properti_nama: string | null;
  properti_ids: number[] | null;
  referensi_konten: string | null;
  materi: string | null;
  target_insight_nama: string | null;
  link_konten: string | null;
  platforms: { id: number; nama: string; link_upload: string | null }[] | null;
};

type Platform = { id: number; nama: string };

const STATUS_OPTIONS = [
  { value: '', label: 'Semua Status' },
  { value: 'belum_ada_jam_tayang', label: 'Belum Ada Jam Tayang' },
  { value: 'menunggu_plotting', label: 'Menunggu Plotting' },
  { value: 'to_do', label: 'To-Do' },
  { value: 'on_progress', label: 'On Progress' },
  { value: 'pending_head_multimedia', label: 'Pending Head Multimedia' },
  { value: 'rejected_head_multimedia', label: 'Rejected - Head Multimedia' },
  { value: 'pending_head_dm', label: 'Pending Head Digital Marketing' },
  { value: 'rejected_head_dm', label: 'Rejected - Head Digital Marketing' },
  { value: 'pending_manager_smbd', label: 'Pending Manager BDSM' },
  { value: 'rejected_manager_smbd', label: 'Rejected - Manager BDSM' },
  { value: 'waiting_publish', label: 'Waiting Publish' },
  { value: 'done', label: 'Done' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'taken_down', label: 'Taken Down' },
];

const REJECTED_STATUSES = ['rejected_head_multimedia', 'rejected_head_dm', 'rejected_manager_smbd'];
const PENDING_APPROVAL_STATUSES = ['pending_head_multimedia', 'pending_head_dm', 'pending_manager_smbd'];

const STATUS_TABS = [
  { value: '', label: 'Semua' },
  { value: 'belum_ada_jam_tayang', label: 'Belum Ada Jam Tayang' },
  { value: 'menunggu_plotting', label: 'Menunggu Plotting' },
  { value: 'to_do', label: 'To-Do' },
  { value: 'on_progress', label: 'On-Progress' },
  { value: 'pending_approval_all', label: 'Pending Approval' },
  { value: 'waiting_publish', label: 'Waiting Publish' },
  { value: 'done', label: 'Done' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'rejected_all', label: 'Rejected' },
  { value: 'taken_down', label: 'Taken Down' },
];

const PAGE_SIZE_OPTIONS = [10, 20, 50];

const selCls = 'w-full border border-slate-300 rounded-lg px-3 py-2 pr-9 text-sm bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none';
const inpCls = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent';

const PIC_FILTER_OPTIONS = Object.keys(PIC_JABATAN);

const BULAN_NAMES_FULL = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

function toLocalDateStr(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ChevronDown() {
  return (
    <svg className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
    </svg>
  );
}

function DateRangePicker({
  dari, sampai,
  onDariChange, onSampaiChange,
}: {
  dari: string; sampai: string;
  onDariChange: (v: string) => void; onSampaiChange: (v: string) => void;
}) {
  const now = wibDayAsLocal(useSimNowOr());
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [hovered, setHovered] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const selecting = !!dari && !sampai;

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  function handleDayClick(ds: string) {
    if (!dari || (dari && sampai)) {
      onDariChange(ds); onSampaiChange('');
    } else if (ds >= dari) {
      onSampaiChange(ds); setOpen(false);
    } else {
      onDariChange(ds);
    }
  }

  function getDays(): (string | null)[] {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const days: (string | null)[] = Array(firstWeekday).fill(null);
    for (let d = 1; d <= daysInMonth; d++) {
      days.push(`${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
    while (days.length % 7 !== 0) days.push(null);
    return days;
  }

  function dayClass(ds: string): string {
    const isStart = ds === dari;
    const isEnd = ds === sampai;
    const rangeEnd = sampai || (selecting && hovered && hovered >= dari ? hovered : null);
    const inRange = !!(dari && rangeEnd && ds > dari && ds < rangeEnd);
    const isToday = ds === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    if (isStart || isEnd) return 'bg-blue-600 text-white rounded-full font-bold z-10';
    if (inRange) return 'bg-blue-100 text-blue-800';
    if (isToday) return 'font-semibold text-blue-500 hover:bg-slate-100 rounded-full';
    return 'text-slate-700 hover:bg-slate-100 rounded-full';
  }

  const prevMonth = () => viewMonth === 0 ? (setViewMonth(11), setViewYear(y => y - 1)) : setViewMonth(m => m - 1);
  const nextMonth = () => viewMonth === 11 ? (setViewMonth(0), setViewYear(y => y + 1)) : setViewMonth(m => m + 1);

  const display = dari || sampai
    ? `${dari ? formatDateDMY(dari) : '?'} — ${sampai ? formatDateDMY(sampai) : '...'}`
    : null;

  function toggleOpen() {
    if (!open) { setViewYear(now.getFullYear()); setViewMonth(now.getMonth()); }
    setOpen(o => !o);
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggleOpen}
        className={`w-full border rounded-lg px-3 py-2 text-sm bg-white text-left flex items-center gap-2 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors ${
          open ? 'border-blue-500' : 'border-slate-300 hover:border-slate-400'
        }`}
      >
        <svg className="w-4 h-4 text-slate-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
        <span className={display ? 'text-slate-800 text-xs' : 'text-slate-400'}>
          {display ?? 'Pilih range tanggal...'}
        </span>
        {(dari || sampai) && (
          <span role="button" onClick={e => { e.stopPropagation(); onDariChange(''); onSampaiChange(''); }}
            className="ml-auto text-slate-300 hover:text-slate-500 cursor-pointer">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </span>
        )}
      </button>

      {open && (
        <div className="absolute z-30 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl p-4 w-72">
          {/* Month nav */}
          <div className="flex items-center justify-between mb-2">
            <button type="button" onClick={prevMonth} className="p-1 rounded hover:bg-slate-100 text-slate-500">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
            </button>
            <span className="text-sm font-semibold text-slate-700">{BULAN_NAMES_FULL[viewMonth]} {viewYear}</span>
            <button type="button" onClick={nextMonth} className="p-1 rounded hover:bg-slate-100 text-slate-500">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
            </button>
          </div>

          <p className="text-xs text-center text-slate-400 mb-2">
            {!dari || (dari && sampai) ? 'Klik tanggal mulai' : 'Klik tanggal akhir'}
          </p>

          {/* Day headers */}
          <div className="grid grid-cols-7 mb-1">
            {['Min','Sen','Sel','Rab','Kam','Jum','Sab'].map(d => (
              <div key={d} className="text-center text-xs text-slate-400 py-0.5">{d}</div>
            ))}
          </div>

          {/* Days grid */}
          <div className="grid grid-cols-7">
            {getDays().map((ds, i) => (
              <div
                key={i}
                className={`flex items-center justify-center h-8 text-xs select-none ${ds ? 'cursor-pointer ' + dayClass(ds) : ''}`}
                onClick={() => ds && handleDayClick(ds)}
                onMouseEnter={() => ds && setHovered(ds)}
                onMouseLeave={() => setHovered(null)}
              >
                {ds ? new Date(ds + 'T00:00').getDate() : ''}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

type FilterState = {
  status: string; platform: string; jamTayang: string; plotting: string;
  tanggalDari: string; tanggalSampai: string;
  akun: string; jenisKonten: string; pic: string;
  targetInsight: string; materi: string; lokasi: LokasiFilterState;
};
const EMPTY_FILTER: FilterState = {
  status: '', platform: '', jamTayang: '', plotting: '', tanggalDari: '', tanggalSampai: '',
  akun: '', jenisKonten: '', pic: '', targetInsight: '', materi: '',
  lokasi: EMPTY_LOKASI_FILTER,
};

export default function KontenPage() {
  const [list, setList] = useState<Konten[]>([]);
  const [statusSlaMap, setStatusSlaMap] = useState<Record<number, Tayang>>({});
  const [platforms, setPlatforms] = useState<Platform[]>([]);
  const [allJenisKonten, setAllJenisKonten] = useState<string[]>([]);
  const [allAkun, setAllAkun] = useState<string[]>([]);
  const [allTargetInsight, setAllTargetInsight] = useState<string[]>([]);
  const [role, setRole] = useState('');
  const [userId, setUserId] = useState('');

  const [activeTab, setActiveTab] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);

  // Filter states — pending (in inputs) + applied (used for filtering)
  const [pendingFilter, setPendingFilter] = useState<FilterState>(EMPTY_FILTER);
  const [appliedFilter, setAppliedFilter] = useState<FilterState>(EMPTY_FILTER);

  // Action states
  const [mulaiLoading, setMulaiLoading] = useState<Set<number>>(new Set());
  const [cancelLoading, setCancelLoading] = useState<Set<number>>(new Set());
  const [takedownLoading, setTakedownLoading] = useState<Set<number>>(new Set());
  const [uploadModal, setUploadModal] = useState<{ id: number; tipe: 'sosmed' } | null>(null);
  const [uploadLinks, setUploadLinks] = useState<Record<number, string>>({});
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const [linkModal, setLinkModal] = useState<{ id: number; mode: 'baru' | 'revisi' | 'edit' } | null>(null);
  const [submitLink, setSubmitLink] = useState('');
  const [submitLinkLoading, setSubmitLinkLoading] = useState(false);
  const [submitLinkError, setSubmitLinkError] = useState('');

  const [pauseModal, setPauseModal] = useState<{ id: number; judul: string } | null>(null);
  const [reschedId, setReschedId] = useState<number | null>(null);
  const { dialog, konfirmasi, info } = useDialog();
  const [resumeLoading, setResumeLoading] = useState<Set<number>>(new Set());

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const simMs = useSimNow();
  const nowIso = simMs !== null ? new Date(simMs).toISOString() : '';

  function loadList() {
    fetch('/api/konten')
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(data => { if (Array.isArray(data)) setList(data); window.dispatchEvent(new Event('konten-changed')); })
      .catch(err => console.error('loadList failed:', err));
    // Status SLA memakai hitungan yang sama dengan Monitoring dan Approval
    fetch('/api/sla/monitoring', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then((m: { konten: { id: number; status_tayang: Tayang }[] }) =>
        setStatusSlaMap(Object.fromEntries(m.konten.map(x => [x.id, x.status_tayang]))))
      .catch(err => console.error('Status SLA gagal dimuat:', err));
  }

  useClockRefresh(loadList);

  useEffect(() => {
    const id = localStorage.getItem('active_user_id');
    const roles = USER_ROLES;
    setUserId(id ?? '');
    setRole(roles[id ?? ''] ?? '');

    loadList();
    fetch('/api/master/platform').then(r => r.ok ? r.json() : []).then(setPlatforms).catch(console.error);
    fetch('/api/master/jenis-konten').then(r => r.ok ? r.json() : []).then((data: { nama: string }[]) => setAllJenisKonten(data.map(j => j.nama))).catch(console.error);
    fetch('/api/master/akun').then(r => r.ok ? r.json() : []).then((data: { nama: string }[]) => setAllAkun(data.map(a => a.nama))).catch(console.error);
    fetch('/api/master/target-insight').then(r => r.ok ? r.json() : []).then((data: { nama: string }[]) => setAllTargetInsight(data.map(t => t.nama))).catch(console.error);

    const handler = () => {
      const id2 = localStorage.getItem('active_user_id');
      setUserId(id2 ?? '');
      setRole(roles[id2 ?? ''] ?? '');
    };
    window.addEventListener('user-changed', handler);
    return () => window.removeEventListener('user-changed', handler);
  }, []);

  async function doDelete(id: number) {
    if (!(await konfirmasi({ judul: 'Hapus konten ini?', pesan: 'Tindakan ini tidak bisa dibatalkan.', tombol: 'Hapus', bahaya: true }))) return;
    const res = await fetch(`/api/konten/${id}`, { method: 'DELETE' });
    if (!res.ok) { void info('Gagal menghapus', 'Gagal menghapus konten. Coba lagi.'); return; }
    loadList();
  }

  async function doMulaiKerjakan(id: number, rencanaMulai?: string | null) {
    if (mulaiLoading.has(id)) return;
    const peringatan = peringatanMulaiAwal(rencanaMulai, nowIso);
    if (peringatan && !(await konfirmasi({ judul: 'Mulai Kerjakan', pesan: peringatan, tombol: 'Mulai' }))) return;
    setMulaiLoading(prev => new Set(prev).add(id));
    const res = await fetch(`/api/konten/${id}/mulai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId }),
    });
    setMulaiLoading(prev => { const s = new Set(prev); s.delete(id); return s; });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      void info('Gagal memulai', data.error ?? 'Gagal mengubah status. Coba lagi.');
      return;
    }
    loadList();
  }

  async function doResume(id: number) {
    if (resumeLoading.has(id)) return;
    setResumeLoading(prev => new Set(prev).add(id));
    try {
      const res = await fetch(`/api/konten/${id}/resume`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { void info('Gagal Resume', data.error ?? 'Coba lagi.'); return; }
      if (data.warnings?.length) void info('Peringatan setelah Resume', data.warnings.join('\n'));
      loadList();
    } finally {
      setResumeLoading(prev => { const s = new Set(prev); s.delete(id); return s; });
    }
  }

  async function doTakedown(id: number) {
    if (takedownLoading.has(id)) return;
    if (!(await konfirmasi({ judul: 'Takedown konten ini?', pesan: 'Status akan berubah jadi Taken Down.', tombol: 'Takedown', bahaya: true }))) return;
    setTakedownLoading(prev => new Set(prev).add(id));
    try {
      const res = await fetch(`/api/konten/${id}/takedown`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        void info('Gagal takedown', data.error ?? 'Gagal takedown konten. Coba lagi.');
      } else {
        loadList();
      }
    } finally {
      setTakedownLoading(prev => { const s = new Set(prev); s.delete(id); return s; });
    }
  }

  async function doCancel(id: number) {
    if (cancelLoading.has(id)) return;
    if (!(await konfirmasi({ judul: 'Batalkan konten ini?', pesan: 'Status akan berubah jadi Cancelled dan tidak bisa diedit.', tombol: 'Batalkan konten', bahaya: true }))) return;
    setCancelLoading(prev => new Set(prev).add(id));
    try {
      const res = await fetch(`/api/konten/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workflow_status: 'cancelled' }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        void info('Gagal membatalkan', data.error ?? 'Gagal membatalkan konten. Coba lagi.');
      } else {
        loadList();
      }
    } finally {
      setCancelLoading(prev => { const s = new Set(prev); s.delete(id); return s; });
    }
  }

  function openUploadModal(id: number, tipe: 'sosmed') {
    setUploadModal({ id, tipe });
    setUploadLinks({});
    setUploadError('');
  }

  async function doUpload() {
    if (!uploadModal) return;
    if (!userId) { setUploadError('Login terlebih dahulu'); return; }
    const kontenRow = list.find(k => k.id === uploadModal.id);
    const links = (kontenRow?.platforms ?? []).map(p => ({ platform_id: p.id, link: (uploadLinks[p.id] ?? '').trim() }));
    setUploadLoading(true);
    const res = await fetch(`/api/konten/${uploadModal.id}/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ links, uploader_user_id: userId }),
    });
    setUploadLoading(false);
    if (!res.ok) { setUploadError((await res.json()).error ?? 'Gagal upload'); return; }
    setUploadModal(null);
    setUploadLinks({});
    setUploadError('');
    loadList();
  }

  function openLinkModal(id: number, status: string) {
    const mode = isRejectedStatus(status) ? 'revisi' : isPendingApprovalStatus(status) ? 'edit' : 'baru';
    setLinkModal({ id, mode });
    setSubmitLink('');
    setSubmitLinkError('');
  }

  async function doSubmitLink() {
    if (!linkModal) return;
    if (!userId) { setSubmitLinkError('Login terlebih dahulu'); return; }
    if (!submitLink.trim()) { setSubmitLinkError('Link wajib diisi'); return; }
    setSubmitLinkLoading(true);
    const res = await fetch(`/api/konten/${linkModal.id}/submit-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ link: submitLink.trim(), submitted_by_user_id: userId }),
    });
    setSubmitLinkLoading(false);
    if (!res.ok) { setSubmitLinkError((await res.json()).error ?? 'Gagal submit link'); return; }
    setLinkModal(null);
    setSubmitLink('');
    setSubmitLinkError('');
    loadList();
  }

  const safeList = Array.isArray(list) ? list : [];

  // Tab counts (from full list, unfiltered)
  const tabCounts: Record<string, number> = {
    '': safeList.length,
    belum_ada_jam_tayang: safeList.filter(k => k.workflow_status === 'belum_ada_jam_tayang').length,
    menunggu_plotting: safeList.filter(k => k.workflow_status === 'menunggu_plotting').length,
    to_do: safeList.filter(k => k.workflow_status === 'to_do').length,
    on_progress: safeList.filter(k => k.workflow_status === 'on_progress').length,
    pending_approval_all: safeList.filter(k => PENDING_APPROVAL_STATUSES.includes(k.workflow_status)).length,
    waiting_publish: safeList.filter(k => k.workflow_status === 'waiting_publish').length,
    done: safeList.filter(k => k.workflow_status === 'done').length,
    cancelled: safeList.filter(k => k.workflow_status === 'cancelled').length,
    rejected_all: safeList.filter(k => REJECTED_STATUSES.includes(k.workflow_status)).length,
    taken_down: safeList.filter(k => k.workflow_status === 'taken_down').length,
  };

  const filtered = safeList.filter(k => {
    const f = appliedFilter;
    if (activeTab === 'rejected_all') {
      if (!REJECTED_STATUSES.includes(k.workflow_status)) return false;
    } else if (activeTab === 'pending_approval_all') {
      if (!PENDING_APPROVAL_STATUSES.includes(k.workflow_status)) return false;
    } else if (activeTab !== '') {
      if (k.workflow_status !== activeTab) return false;
    } else {
      if (f.status && k.workflow_status !== f.status) return false;
    }
    if (f.platform && !k.platform_nama?.split(', ').includes(f.platform)) return false;
    if (f.jamTayang && (f.jamTayang === 'sudah') !== !!k.jam_tayang) return false;
    if (f.plotting && (f.plotting === 'sudah') !== !!k.plotted_at) return false;
    if (f.tanggalDari && toLocalDateStr(k.tanggal_tayang) < f.tanggalDari) return false;
    if (f.tanggalSampai && toLocalDateStr(k.tanggal_tayang) > f.tanggalSampai) return false;
    if (f.akun && k.akun_nama !== f.akun) return false;
    if (f.jenisKonten && k.jenis_konten_nama !== f.jenisKonten) return false;
    if (f.pic && !splitPicNames(k.pic_name).includes(f.pic)) return false;
    if (f.targetInsight && !k.target_insight_nama?.split(', ').includes(f.targetInsight)) return false;
    if (f.materi && !k.materi?.toLowerCase().includes(f.materi.toLowerCase())) return false;
    if (f.lokasi.tipe) {
      if (k.tipe_lokasi !== f.lokasi.tipe) return false;
      if (f.lokasi.tipe === 'kota') {
        if (f.lokasi.kota && k.lokasi_kota !== f.lokasi.kota) return false;
      } else if (f.lokasi.tipe === 'segmented') {
        if (f.lokasi.kota) {
          if (k.lokasi_kota !== f.lokasi.kota) return false;
          if (f.lokasi.properti_ids.length > 0) {
            const kIds = k.properti_ids ?? [];
            if (!f.lokasi.properti_ids.some(id => kIds.includes(id))) return false;
          }
        }
      } else if (f.lokasi.tipe === 'lokasi') {
        if (f.lokasi.properti_ids.length > 0) {
          const kIds = k.properti_ids ?? [];
          if (!f.lokasi.properti_ids.some(id => kIds.includes(id))) return false;
        }
      }
    }
    return true;
  });

  const activeFilterCount = Object.entries(appliedFilter)
    .filter(([key, val]) => {
      if (key === 'status' && activeTab !== '') return false;
      if (key === 'lokasi') return !!(val as LokasiFilterState).tipe;
      return !!val;
    })
    .length;

  function clearFilters() {
    setPendingFilter(EMPTY_FILTER);
    setAppliedFilter(EMPTY_FILTER);
  }

  useEffect(() => { setCurrentPage(1); }, [activeTab, appliedFilter]);

  // Summary stats
  const totalAll = safeList.length;
  const countByAkun = list.reduce<Record<string, number>>((acc, k) => {
    const key = k.akun_nama ?? '—';
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
  const byAkun = allAkun.length > 0
    ? allAkun.map(nama => [nama, countByAkun[nama] ?? 0] as [string, number]).sort((a, b) => b[1] - a[1])
    : Object.entries(countByAkun).sort((a, b) => b[1] - a[1]);
  const countByJenis = list.reduce<Record<string, number>>((acc, k) => {
    const key = k.jenis_konten_nama ?? '—';
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
  const byJenis = allJenisKonten.length > 0
    ? allJenisKonten.map(nama => [nama, countByJenis[nama] ?? 0] as [string, number]).sort((a, b) => b[1] - a[1])
    : Object.entries(countByJenis).sort((a, b) => b[1] - a[1]);

  const sudahJamTayang = safeList.filter(k => !!k.jam_tayang).length;
  const sudahPlotting = safeList.filter(k => !!k.plotted_at).length;

  const totalPages = Math.ceil(filtered.length / pageSize);
  const safePage = Math.min(currentPage, Math.max(1, totalPages));
  const pagedFiltered = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const exportKonten = async () => {
    try {
      await unduhExcel({
        judul: 'Daftar Konten',
        subjudul: `${filtered.length} konten`,
        head: KONTEN_EXPORT_HEAD,
        rows: buildKontenExportRows(filtered.map(k => ({ ...k, status_sla: statusSlaMap[k.id] })), simMs),
        berkas: 'DaftarKonten.xlsx',
        sheet: 'Konten',
      });
    } catch { void info('Gagal export', 'Gagal export Excel. Coba lagi.'); }
  };

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Daftar Konten</h1>
          <p className="text-sm text-slate-400 mt-0.5">{filtered.length} konten ditemukan</p>
        </div>
        <div className="flex items-center gap-2">
          <ExportButtons onExcel={exportKonten} />
          {role && role !== 'tim_sosmed' && (
            <Link href="/konten/new"
              className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg shadow-sm transition-colors print:hidden">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              Tambahkan Konten
            </Link>
          )}
        </div>
      </div>

      {/* Status Tabs — paling atas */}
      <div className="print:hidden flex gap-1.5 mb-4 overflow-x-auto pb-1.5 [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-track]:bg-slate-100 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-400 [&::-webkit-scrollbar-thumb]:rounded-full">
        {STATUS_TABS.map(tab => (
          <button
            key={tab.value}
            onClick={() => setActiveTab(tab.value)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === tab.value
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600 hover:border-blue-300 hover:text-slate-800'
            }`}
          >
            {tab.label}
            <span className={`ml-1.5 text-xs font-bold ${activeTab === tab.value ? 'text-blue-100' : 'text-slate-400'}`}>
              ({tabCounts[tab.value] ?? 0})
            </span>
          </button>
        ))}
      </div>

      {/* Filter — collapsible */}
      <div className="print:hidden bg-white border border-slate-200 rounded-xl shadow-sm mb-5">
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
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white text-xs font-bold">
                {activeFilterCount}
              </span>
            )}
          </div>
          <svg
            className={`w-4 h-4 text-slate-400 transition-transform ${filterOpen ? 'rotate-45' : ''}`}
            fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
        </button>

        {filterOpen && (
          <div className="border-t border-slate-200 p-4">
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 mb-4">

              {/* Akun */}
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

              {/* Jenis Konten */}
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

              {/* PIC */}
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1.5">PIC</p>
                <div className="relative">
                  <select className={selCls} value={pendingFilter.pic} onChange={e => setPendingFilter(f => ({ ...f, pic: e.target.value }))}>
                    <option value="">Semua</option>
                    {PIC_FILTER_OPTIONS.map(name => (
                      <option key={name} value={name}>{formatPicLabel(name)}</option>
                    ))}
                  </select>
                  <ChevronDown />
                </div>
              </div>

              {/* Target Insight */}
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1.5">Target Insight</p>
                <div className="relative">
                  <select className={selCls} value={pendingFilter.targetInsight} onChange={e => setPendingFilter(f => ({ ...f, targetInsight: e.target.value }))}>
                    <option value="">Semua</option>
                    {allTargetInsight.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <ChevronDown />
                </div>
              </div>

              {/* Range Tanggal Tayang — single field picker */}
              <div className="col-span-2">
                <p className="text-xs font-medium text-slate-500 mb-1.5">Range Tanggal Tayang</p>
                <DateRangePicker
                  dari={pendingFilter.tanggalDari}
                  sampai={pendingFilter.tanggalSampai}
                  onDariChange={v => setPendingFilter(f => ({ ...f, tanggalDari: v }))}
                  onSampaiChange={v => setPendingFilter(f => ({ ...f, tanggalSampai: v }))}
                />
              </div>

              {/* Lokasi */}
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1.5">Lokasi</p>
                <LokasiFilterPicker
                  value={pendingFilter.lokasi}
                  onChange={v => setPendingFilter(f => ({ ...f, lokasi: v }))}
                />
              </div>

              {/* Materi */}
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1.5">Materi</p>
                <input type="text" className={inpCls} placeholder="Cari materi..."
                  value={pendingFilter.materi} onChange={e => setPendingFilter(f => ({ ...f, materi: e.target.value }))} />
              </div>

              {/* Status (hanya saat tab Semua) */}
              {activeTab === '' && (
                <div>
                  <p className="text-xs font-medium text-slate-500 mb-1.5">Status</p>
                  <div className="relative">
                    <select className={selCls} value={pendingFilter.status} onChange={e => setPendingFilter(f => ({ ...f, status: e.target.value }))}>
                      {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <ChevronDown />
                  </div>
                </div>
              )}

              {/* Jam Tayang: sudah atau belum diset Head Digital Marketing */}
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1.5">Jam Tayang</p>
                <div className="relative">
                  <select className={selCls} value={pendingFilter.jamTayang} onChange={e => setPendingFilter(f => ({ ...f, jamTayang: e.target.value }))}>
                    <option value="">Semua</option>
                    <option value="sudah">Sudah diset</option>
                    <option value="belum">Belum diset</option>
                  </select>
                  <ChevronDown />
                </div>
              </div>

              {/* Plotting: sudah atau belum diplot Head Multimedia */}
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1.5">Plotting</p>
                <div className="relative">
                  <select className={selCls} value={pendingFilter.plotting} onChange={e => setPendingFilter(f => ({ ...f, plotting: e.target.value }))}>
                    <option value="">Semua</option>
                    <option value="sudah">Sudah diplotting</option>
                    <option value="belum">Belum diplotting</option>
                  </select>
                  <ChevronDown />
                </div>
              </div>

              {/* Platform */}
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1.5">Platform</p>
                <div className="relative">
                  <select className={selCls} value={pendingFilter.platform} onChange={e => setPendingFilter(f => ({ ...f, platform: e.target.value }))}>
                    <option value="">Semua Platform</option>
                    {platforms.map(p => <option key={p.id} value={p.nama}>{p.nama}</option>)}
                  </select>
                  <ChevronDown />
                </div>
              </div>

            </div>

            {/* Apply + Reset buttons */}
            <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
              <button
                onClick={() => setAppliedFilter(pendingFilter)}
                className="px-4 py-2 text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors"
              >
                Terapkan
              </button>
              <button
                onClick={clearFilters}
                className="px-4 py-2 text-sm font-semibold bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors"
              >
                Reset
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Summary — di bawah filter */}
      {totalAll > 0 && (
        <div className="print:hidden mb-5 bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
          <p className="text-sm font-semibold text-slate-700 mb-3">Summary:</p>
          <div className="flex flex-wrap gap-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-slate-700 text-white font-medium">
              Semua <span className="font-bold">({totalAll})</span>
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
            <span className="w-px bg-slate-200 self-stretch shrink-0" />
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-emerald-50 text-emerald-700 font-medium border border-emerald-100">
              Sudah set jam tayang <span className="font-bold text-emerald-900">{sudahJamTayang}/{totalAll}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-violet-50 text-violet-700 font-medium border border-violet-100">
              Sudah plotting <span className="font-bold text-violet-900">{sudahPlotting}/{totalAll}</span>
            </span>
          </div>
        </div>
      )}

      {/* Table */}
      {/* Tabel digulir di dalam kotaknya sendiri supaya header bisa dibekukan tanpa menghilangkan gulir samping */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-auto max-h-[calc(100vh-8rem)] print:max-h-none print:overflow-visible" id="konten-table">
        <table className="w-full text-sm">
          <thead className="[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:bg-slate-50 [&_th]:shadow-[inset_0_-1px_0_#e2e8f0] print:[&_th]:static">
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-left">
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider w-8">No.</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider w-14">ID</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Materi</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Tgl Tayang</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Akun</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Platform</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Konten</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Jenis Konten</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">PIC</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Bobot</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Tgl Produksi</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Jam Mulai Approval Manager</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Sisa Waktu</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Lokasi</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Target Insight</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider">Status</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider whitespace-nowrap">Status SLA</th>
              <th className="px-4 py-3 font-semibold text-xs uppercase tracking-wider text-right print:hidden">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {pagedFiltered.map((k, idx) => (
              <tr key={k.id} className="hover:bg-slate-50 transition-colors group">
                <td className="px-4 py-3.5 text-slate-400 text-xs">{(safePage - 1) * pageSize + idx + 1}</td>
                <td className="px-4 py-3.5 text-slate-400 text-xs font-mono">{formatKontenId(k)}</td>
                <td className="px-4 py-3.5 max-w-[180px]">
                  <Link href={`/konten/${k.id}`} className="font-medium text-blue-600 hover:text-blue-800 hover:underline block truncate">
                    {k.materi ?? '-'}
                  </Link>
                </td>
                <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                  {formatDateDMY(k.tanggal_tayang)}
                  {k.jam_tayang
                    ? <span className="block text-xs font-semibold text-blue-600">{fmtJam(k.jam_tayang)} WIB</span>
                    : <span className="block text-xs text-slate-400">jam belum diset</span>}
                </td>
                <td className="px-4 py-3.5 text-slate-600 max-w-[120px] truncate">{k.akun_nama ?? '-'}</td>
                <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">{buildPlatformStr(k.platform_nama, k.tipe_lokasi)}</td>
                <td className="px-4 py-3.5 text-slate-600 max-w-[110px] truncate">{k.tipe_konten_nama ?? '-'}</td>
                <td className="px-4 py-3.5 text-slate-600 max-w-[120px] truncate">{k.jenis_konten_nama ?? '-'}</td>
                <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">{formatPicLabel(k.pic_name)}</td>
                <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                  {k.plotted_at && k.bobot
                    ? `${k.bobot === 'major' ? 'Major' : 'Minor'}${k.produksi_durasi_menit ? ` · ${fmtDurasi(k.produksi_durasi_menit)}` : ''}`
                    : '-'}
                </td>
                <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                  {(k.plotted_at || k.kategori === 'non_sosmed') && k.tanggal_produksi ? formatDateDMY(k.tanggal_produksi) : '-'}
                  {k.plotted_at && k.produksi_rencana?.rencana_mulai && k.produksi_rencana.rencana_selesai && (
                    <span className="block text-xs font-semibold text-blue-600">{fmtJam(k.produksi_rencana.rencana_mulai)}–{fmtJam(k.produksi_rencana.rencana_selesai)} WIB</span>
                  )}
                </td>
                <td className="px-4 py-3.5 text-slate-600 whitespace-nowrap">
                  {(() => {
                    const m = jamMulaiApprovalManager(k);
                    return m ? <>{m.tanggal}<span className="block text-xs font-semibold text-blue-600">{m.jam} WIB</span></> : '-';
                  })()}
                </td>
                {(() => {
                  // sisa waktu mengikuti tahap yang sedang berjalan: produksi, revisi, approval, atau upload
                  const t = k.tahap_aktif && k.tahap_aktif.batas_at && !['done', 'cancelled', 'taken_down'].includes(k.workflow_status) ? k.tahap_aktif : null;
                  if (!t) return <td className="px-4 py-3.5 text-slate-400">-</td>;
                  const label = TAHAP_LABEL[t.tahap as TahapKode] ?? t.tahap;
                  if (k.sedang_pause && (t.tahap === 'produksi' || t.tahap === 'revisi')) {
                    const beku = k.pause_sisa_menit;
                    return (
                      <td className="px-4 py-3.5 tabular-nums min-w-[200px]">
                        {beku == null ? <span className="text-slate-400">-</span>
                          : beku >= 0
                            ? <span className="text-slate-600">{fmtDurasi(beku)}</span>
                            : <span className="text-red-600 font-semibold">Over {fmtDurasi(-beku)}</span>}
                        <span className="block text-xs text-slate-400 max-w-[220px]">{label} · waktu dibekukan</span>
                      </td>
                    );
                  }
                  const tgl = (iso: string) => wibDateStr(new Date(iso)).split('-').reverse().join('-');
                  const nowMs = nowIso ? new Date(nowIso).getTime() : null;
                  // jadwal upload belum dibuka: hitung mundur belum berjalan
                  if (t.tahap === 'unggah' && nowMs !== null) {
                    const buka = unggahMulai(new Date(t.tersedia_at), t.rencana_mulai ? new Date(t.rencana_mulai) : null);
                    if (nowMs < buka.getTime()) {
                      return (
                        <td className="px-4 py-3.5 tabular-nums min-w-[200px]">
                          <span className="text-slate-400">-</span>
                          <span className="block text-xs text-slate-400 max-w-[220px]">Jadwal upload dibuka {fmtJam(buka.toISOString())} {tgl(buka.toISOString())}</span>
                        </td>
                      );
                    }
                  }
                  const sisa = nowIso ? diffMinutes(new Date(t.batas_at!), new Date(nowIso)) : null;
                  const batasKuning = ['head_multimedia', 'head_dm', 'manager_smbd'].includes(t.tahap) ? 5 : 15;
                  return (
                    <td className="px-4 py-3.5 tabular-nums min-w-[200px]">
                      {sisa === null ? <span className="text-slate-400">-</span>
                        : sisa >= 0
                          ? <span className={sisa <= batasKuning ? 'text-amber-600 font-semibold' : 'text-slate-600'}>{fmtDurasi(sisa)}</span>
                          : <span className="text-red-600 font-semibold">Over {fmtDurasi(-sisa)}</span>}
                      <span className="block text-xs text-slate-400 max-w-[220px]">{label} · batas {fmtJam(t.batas_at)} {tgl(t.batas_at!)}</span>
                    </td>
                  );
                })()}
                <td className="px-4 py-3.5 text-slate-600 max-w-[120px] truncate">{buildLokasi(k.tipe_lokasi, k.lokasi_kota, k.properti_nama)}</td>
                <td className="px-4 py-3.5 text-slate-600 max-w-[130px] truncate">{k.target_insight_nama ?? '-'}</td>
                <td className="px-4 py-3.5">
                  <div className="flex flex-col items-start gap-1">
                    <StatusBadge status={k.workflow_status} detail />
                    {k.sedang_pause && <span className={`${BADGE_DASAR} bg-orange-500 text-white`}>Dijeda</span>}
                    {k.pause_terbuka && <span className="text-xs text-amber-700 whitespace-nowrap">Pause menunggu persetujuan</span>}
                    {k.reschedule_terbuka && <span className="text-xs text-violet-700 whitespace-nowrap">Reschedule menunggu persetujuan</span>}
                  </div>
                </td>
                <td className="px-4 py-3.5">
                  {statusSlaMap[k.id] ? <StatusTayangChip chip={statusSlaMap[k.id]} /> : <span className="text-slate-400">-</span>}
                </td>
                <td className="px-4 py-3.5 print:hidden">
                  <div className="flex items-center gap-1 justify-end">
                    {role === 'tim_sosmed' && k.workflow_status === 'waiting_publish' && (
                      <button
                        onClick={() => openUploadModal(k.id, 'sosmed')}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-violet-600 hover:bg-violet-50 transition-colors cursor-pointer"
                        title="Upload Link Sosmed"
                        aria-label={`Upload link: ${k.materi ?? k.id}`}
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                        </svg>
                      </button>
                    )}
                    {role === 'head_dm' && k.kategori !== 'non_sosmed' && ['belum_ada_jam_tayang', 'menunggu_plotting', 'to_do'].includes(k.workflow_status) && (
                      <Link
                        href={`/konten/${k.id}/jam-tayang`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-cyan-700 hover:bg-cyan-50 transition-colors"
                        title={k.jam_tayang ? 'Ubah Jam Tayang' : 'Set Jam Tayang'}
                        aria-label={`Set jam tayang: ${k.materi ?? k.id}`}
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </Link>
                    )}
                    {role === 'head_multimedia' && k.kategori !== 'non_sosmed' && ['menunggu_plotting', 'to_do'].includes(k.workflow_status) && (
                      <Link
                        href={`/konten/${k.id}/plotting`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 transition-colors"
                        title={k.workflow_status === 'to_do' ? 'Ubah Plotting' : 'Plotting Staff'}
                        aria-label={`Plotting: ${k.materi ?? k.id}`}
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                      </Link>
                    )}
                    {tampilAjukanReschedule(k, role) && (
                      <button
                        onClick={() => setReschedId(k.id)}
                        className="p-1.5 rounded-lg text-violet-600 hover:text-violet-800 hover:bg-violet-50 transition-colors cursor-pointer"
                        title="Reschedule (tukar Jam Tayang)"
                        aria-label={`Reschedule: ${k.materi ?? k.id}`}
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                        </svg>
                      </button>
                    )}
                    {tampilAjukanPause(k, isPicOf(userId, k.pic_name)) && (
                      <button
                        onClick={() => setPauseModal({ id: k.id, judul: k.materi ?? k.judul })}
                        className="p-1.5 rounded-lg text-amber-600 hover:text-amber-800 hover:bg-amber-50 transition-colors cursor-pointer"
                        title="Ajukan Pause"
                        aria-label={`Ajukan Pause: ${k.materi ?? k.id}`}
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </button>
                    )}
                    {tampilResume(k, isPicOf(userId, k.pic_name)) && (
                      <button
                        onClick={() => doResume(k.id)}
                        disabled={resumeLoading.has(k.id)}
                        className="px-2 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition-colors cursor-pointer"
                        title="Resume (lanjutkan produksi)"
                        aria-label={`Resume: ${k.materi ?? k.id}`}
                      >
                        Resume
                      </button>
                    )}
                    {isPicOf(userId, k.pic_name) && !k.sedang_pause && canSubmitLink(k.workflow_status) && (
                      <button
                        onClick={() => openLinkModal(k.id, k.workflow_status)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                        title={isRejectedStatus(k.workflow_status) ? 'Submit Ulang Link Revisi' : isPendingApprovalStatus(k.workflow_status) ? 'Edit Link yang Diajukan' : 'Submit Link untuk Approval'}
                        aria-label={`Submit link: ${k.materi ?? k.id}`}
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 010 5.656l-3 3a4 4 0 01-5.656-5.656l1.5-1.5m5.656-1.828a4 4 0 000-5.656l-1.5-1.5a4 4 0 00-5.656 0l-3 3a4 4 0 000 5.656l1.5 1.5" />
                        </svg>
                      </button>
                    )}
                    {k.workflow_status === 'to_do' && !k.reschedule_terbuka && isPicOf(userId, k.pic_name) && (
                      <button
                        onClick={() => doMulaiKerjakan(k.id, k.produksi_rencana?.rencana_mulai)}
                        disabled={mulaiLoading.has(k.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-green-600 hover:bg-green-50 transition-colors disabled:opacity-50 cursor-pointer"
                        title="Mulai Kerjakan"
                        aria-label={`Mulai kerjakan: ${k.materi ?? k.id}`}
                      >
                        {mulaiLoading.has(k.id) ? (
                          <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                          </svg>
                        ) : (
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                        )}
                      </button>
                    )}
                    <Link
                      href={`/konten/${k.id}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                      title="Lihat"
                      aria-label={`Lihat konten: ${k.materi ?? k.id}`}
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    </Link>
                    {canEditKonten(k.workflow_status) && (
                      <Link
                        href={`/konten/${k.id}/edit`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                        title="Edit"
                        aria-label={`Edit konten: ${k.materi ?? k.id}`}
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                      </Link>
                    )}
                    {canDeleteKonten(k.workflow_status) && (
                    <button
                      onClick={() => doDelete(k.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      title="Hapus"
                      aria-label={`Hapus konten: ${k.materi ?? k.id}`}
                    >
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                    </button>
                    )}
                    {APPROVAL_ROLES.includes(role) && !['cancelled', 'done', 'taken_down'].includes(k.workflow_status) && (
                      <button
                        onClick={() => doCancel(k.id)}
                        disabled={cancelLoading.has(k.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-orange-600 hover:bg-orange-50 transition-colors cursor-pointer disabled:opacity-50"
                        title="Cancel"
                        aria-label={`Cancel konten: ${k.materi ?? k.id}`}
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                        </svg>
                      </button>
                    )}
                    {APPROVAL_ROLES.includes(role) && k.workflow_status === 'done' && (
                      <button
                        onClick={() => doTakedown(k.id)}
                        disabled={takedownLoading.has(k.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                        title="Takedown"
                        aria-label={`Takedown konten: ${k.materi ?? k.id}`}
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 9.75l4.5 4.5m0-4.5l-4.5 4.5M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={18} className="px-5 py-12 text-center text-slate-400">
                  <div className="flex flex-col items-center gap-2">
                    <svg className="w-8 h-8 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    <p className="text-sm">Tidak ada konten yang sesuai filter.</p>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Upload Modal */}
      {uploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" onClick={() => setUploadModal(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">Upload Link Publikasi</h2>
              <button onClick={() => setUploadModal(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            {uploadError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{uploadError}</p>
            )}
            <div className="mb-4 space-y-3">
              {(list.find(k => k.id === uploadModal.id)?.platforms ?? []).map(p => (
                <div key={p.id}>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Link Publikasi - {p.nama} <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="url"
                    className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                    value={uploadLinks[p.id] ?? ''}
                    onChange={e => setUploadLinks(prev => ({ ...prev, [p.id]: e.target.value }))}
                    placeholder="https://..."
                  />
                </div>
              ))}
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setUploadModal(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors">
                Batal
              </button>
              <button
                onClick={doUpload}
                disabled={uploadLoading}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer transition-colors"
              >
                {uploadLoading ? 'Mengupload...' : 'Submit Upload'}
              </button>
            </div>
          </div>
        </div>
      )}

      {pauseModal && (
        <PauseModal
          kontenId={pauseModal.id}
          userId={userId}
          judul={pauseModal.judul}
          onClose={() => setPauseModal(null)}
          onDone={() => { setPauseModal(null); loadList(); }}
        />
      )}

      {reschedId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 print:hidden">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" onClick={() => setReschedId(null)} />
          <div role="dialog" aria-modal="true" className="relative w-full max-w-xl shadow-2xl rounded-xl text-left">
            <RescheduleForm
              kontenId={reschedId}
              userId={userId}
              onCancel={() => setReschedId(null)}
              onDone={() => { setReschedId(null); loadList(); }}
            />
          </div>
        </div>
      )}

      {dialog}

      {/* Submit Link Modal */}
      {linkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" onClick={() => setLinkModal(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">
                {linkModal.mode === 'revisi' ? 'Submit Ulang Link Hasil Revisi' : linkModal.mode === 'edit' ? 'Edit Link yang Diajukan' : 'Submit Link untuk Approval'}
              </h2>
              <button onClick={() => setLinkModal(null)} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            {submitLinkError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{submitLinkError}</p>
            )}
            <div className="mb-4">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Link Hasil Kerja <span className="text-red-500">*</span>
              </label>
              <input
                type="url"
                className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                value={submitLink}
                onChange={e => setSubmitLink(e.target.value)}
                placeholder="https://..."
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setLinkModal(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors">
                Batal
              </button>
              <button
                onClick={doSubmitLink}
                disabled={submitLinkLoading}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer transition-colors"
              >
                {submitLinkLoading ? 'Mengirim...' : 'Submit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pagination */}
      {(totalPages > 1 || filtered.length > 0) && (
        <div className="print:hidden flex items-center justify-between mt-4 flex-wrap gap-3">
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
                      p === safePage
                        ? 'bg-blue-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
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
    </div>
  );
}
