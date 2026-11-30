'use client';

import RescheduleForm from './reschedule-form';
import PauseModal from '../../components/PauseModal';
import { useDialog } from '../../components/useDialog';
import KeputusanPermintaan from './keputusan-permintaan';
import { tampilAjukanPause, tampilAjukanReschedule, tampilKeputusanPause, tampilKeputusanReschedule } from '@/lib/konten-aksi';
import { Fragment, useEffect, useState, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import StatusBadge from '../../components/StatusBadge';
import { fmtJam, fmtWib, fmtDurasi, isNonSosmed, KATEGORI_LABEL, normKategori, peringatanMulaiAwal, TAHAP_LABEL } from '@/lib/sla';
import { fmtSisaProduksi, waktuAcuanSla } from '@/lib/pause';
import { useClockRefresh } from '@/lib/use-clock-refresh';
import { useSimNow } from '@/lib/use-sim-now';
import { formatPicLabel, formatUserLabel, formatKontenKode, USER_ROLES, isPicOf, STAGE_BY_ROLE, canSubmitLink, canEditKonten, canDeleteKonten, isRejectedStatus, isPendingApprovalStatus } from '@/lib/pic-utils';

const LOKASI_TYPE_LABELS: Record<string, string> = {
  lokasi: 'Lokasi',
  segmented: 'Segmented',
  kota: 'Kota',
  global: 'Global',
};

type Properti = { id: number; nama: string; kota: string };
type Upload = { id: number; tipe: string; bukti: string; uploader_name: string; created_at: string };
type Approval = { id: number; tipe: string; tahap: number | null; submission_id: number | null; action: string; alasan: string; foto_revisi: string | null; approver_name: string; created_at: string };
type LinkSubmission = { id: number; tahap: number; link: string; submitted_by_name: string; created_at: string };
type TargetInsight = { id: number; nama: string };
type TahapRow = {
  id: number; tahap: string; attempt: number; durasi_menit: number; tingkat_revisi: string | null;
  rencana_mulai: string | null; rencana_selesai: string | null; tersedia_at: string | null; mulai_at: string | null;
  selesai_at: string | null; batas_at: string | null; hasil: string | null; over_menit: number | null; keputusan: string | null;
};
type ProjectionData = {
  stages: { tahap: string; mulai: string; selesai: string }[];
  selesaiUnggah: string; kelebihanMenit: number; melewatiJamTayang: boolean;
};
type KontenPlatform = { id: number; nama: string; link_upload: string | null };
type Konten = {
  id: number; judul: string; tanggal_tayang: string; tanggal_produksi: string;
  workflow_status: string; created_at: string; kategori?: string;
  pic_name: string; akun_nama: string; platform_nama: string; jenis_konten_nama: string;
  tipe_konten_nama: string;
  target_insights: TargetInsight[];
  tipe_lokasi: string; lokasi_kota: string;
  catatan: string; referensi_konten: string; materi: string; link_konten: string | null;
  properti: Properti[]; uploads: Upload[]; approvals: Approval[]; link_submissions: LinkSubmission[];
  platforms: KontenPlatform[];
  tanggal_tayang_str: string; tanggal_produksi_str: string | null;
  jam_tayang: string | null; jam_manager: string | null; plotted_at: string | null; perlu_plot_ulang: boolean;
  current_attempt: number; plotting_warnings: string[] | null; kelebihan_tayang_menit: number | null;
  sedang_pause: boolean;
  reschedule_terbuka: { id: number; alasan: string; requester_nama: string | null } | null;
  pauses: { id: number; status: string; alasan: string; sisa_menit: number | null; disetujui_at: string | null }[];
  now: string; pics: { id: number; nama: string }[]; tahap: TahapRow[];
  projection: ProjectionData | null;
  tingkat_revisi_options: { id: number; tingkat: string; durasi_menit: number }[];
  bobot: { id: number; bobot: string; durasi_menit: number } | null;
};

const STAGE_LABELS: Record<number, string> = { 1: 'Head Multimedia', 2: 'Head Digital Marketing', 3: 'Manager BDSM' };

function formatDateDMY(s: string | null | undefined): string {
  if (!s) return '-';
  const d = new Date(s);
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}

function formatDateTime(s: string): string {
  const d = new Date(s);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${dd}-${mm}-${d.getFullYear()} ${hh}:${min}:${ss}`;
}

function SummaryCard({ icon, iconBg, iconColor, label, value }: {
  icon: React.ReactNode; iconBg: string; iconColor: string; label: string; value: string;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${iconBg} ${iconColor}`}>
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-slate-400 text-xs mb-0.5">{label}</p>
          <p className="text-slate-800 font-semibold text-sm truncate">{value}</p>
        </div>
      </div>
    </div>
  );
}

function Section({ title, icon, children, right }: { title: string; icon: React.ReactNode; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <span className="text-blue-500">{icon}</span>
          {title}
        </h2>
        {right}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <p className="text-slate-400 text-xs uppercase tracking-wide font-semibold mb-1">{label}</p>
      <p className="text-slate-800 font-medium text-sm">{value || '-'}</p>
    </div>
  );
}

type TimelineEvent = {
  key: string;
  created_at: string;
  color: string;
  badgeLabel: string;
  badgeClass: string;
  title: string;
  subtitle: string;
  note?: string | null;
  foto?: string | null;
};

function HasilTahap({ t, now, dijedaSejak }: { t: TahapRow; now: string; dijedaSejak?: string | null }) {
  if (t.selesai_at) {
    return t.hasil === 'over'
      ? <span className="text-red-600 font-semibold">Over {t.over_menit} menit</span>
      : <span className="text-emerald-600 font-semibold">On-time</span>;
  }
  if (t.tersedia_at) {
    const lewat = t.batas_at && waktuAcuanSla(t.tahap, new Date(now), dijedaSejak) > new Date(t.batas_at);
    return lewat ? <span className="text-red-600 font-semibold">Melewati batas</span> : <span className="text-blue-600 font-semibold">Berjalan</span>;
  }
  return <span className="text-slate-400">Belum</span>;
}

/** Jam aktual satu tahap. Upload dan approval dihitung sejak jadwalnya dibuka (rencana mulai), bukan sejak konten tersedia. */
function aktualTahap(t: TahapRow, now: string): string {
  let mulai = t.mulai_at ?? t.tersedia_at;
  if (!mulai) return '-';
  const berjadwal = t.tahap === 'unggah' || t.tahap === 'head_multimedia' || t.tahap === 'head_dm' || t.tahap === 'manager_smbd';
  if (berjadwal && t.rencana_mulai && new Date(t.rencana_mulai) > new Date(mulai)) {
    if (t.selesai_at && new Date(t.selesai_at) < new Date(t.rencana_mulai)) return `${fmtJam(t.selesai_at)} (lebih awal)`;
    if (!t.selesai_at && new Date(now) < new Date(t.rencana_mulai)) return t.tahap === 'unggah' ? 'Menunggu jadwal upload' : 'Menunggu jadwal approval';
    mulai = t.rencana_mulai;
  }
  return `${fmtJam(mulai)} - ${t.selesai_at ? fmtJam(t.selesai_at) : '...'}`;
}

const thSla = 'px-3 py-2 font-semibold text-xs uppercase tracking-wide';

/** Satu tabel tahap. Kolom Rencana hanya dipakai pada pengerjaan awal dan publikasi (revisi tidak punya rencana). */
function TahapTable({ rows, now, rencana, dijedaSejak }: { rows: TahapRow[]; now: string; rencana: boolean; dijedaSejak: string | null }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="bg-blue-900 text-white text-left">
          <th className={thSla}>Tahap</th>
          {rencana && <th className={thSla}>Rencana</th>}
          <th className={thSla}>Aktual</th>
          <th className={thSla}>Batas</th>
          <th className={thSla}>Hasil</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200">
        {rows.map(t => (
          <tr key={t.id}>
            <td className="px-3 py-2 font-medium text-slate-700 whitespace-nowrap">
              {TAHAP_LABEL[t.tahap as keyof typeof TAHAP_LABEL] ?? t.tahap}{t.tingkat_revisi ? ` (${t.tingkat_revisi})` : ''}
            </td>
            {rencana && <td className="px-3 py-2 text-slate-500 tabular-nums whitespace-nowrap">{t.rencana_mulai ? `${fmtJam(t.rencana_mulai)} - ${fmtJam(t.rencana_selesai)}` : '-'}</td>}
            <td className="px-3 py-2 text-slate-500 tabular-nums whitespace-nowrap">{aktualTahap(t, now)}</td>
            <td className="px-3 py-2 text-slate-500 tabular-nums">{fmtJam(t.batas_at)}</td>
            <td className="px-3 py-2"><HasilTahap t={t} now={now} dijedaSejak={dijedaSejak} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Kelompok per putaran: putaran yang sudah lewat diciutkan jadi satu baris ringkasan, bisa dibuka. */
function RoundGroup({ title, summary, rows, now, rencana, defaultOpen, dijedaSejak }: {
  title: string; summary?: string; rows: TahapRow[]; now: string; rencana: boolean; defaultOpen: boolean; dijedaSejak: string | null;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg border border-slate-200 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-3 py-2.5 bg-slate-50 hover:bg-slate-100 text-left cursor-pointer"
      >
        <span className="text-sm font-semibold text-slate-700">{title}</span>
        <span className="flex items-center gap-2 text-xs text-slate-500">
          {summary}
          <svg className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        </span>
      </button>
      {open && <div className="overflow-x-auto"><TahapTable rows={rows} now={now} rencana={rencana} dijedaSejak={dijedaSejak} /></div>}
    </div>
  );
}

/**
 * Rangkaian tahap dikelompokkan menurut putaran: Pengerjaan awal, Revisi 1, Revisi 2, ..., lalu Publikasi paling bawah.
 * Baris urut kejadian (id). Tahap yang tidak sempat berjalan karena putarannya ditolak lebih dulu tidak ditampilkan.
 */
function buildRounds(rows: TahapRow[]) {
  const sorted = [...rows].filter(t => t.tahap !== 'unggah').sort((a, b) => a.id - b.id);
  const groups: { title: string; rows: TahapRow[]; awal: boolean }[] = [{ title: 'Pengerjaan awal', rows: [], awal: true }];
  for (const t of sorted) {
    if (t.tahap === 'revisi') groups.push({ title: `Revisi ${groups.length}${t.tingkat_revisi ? ` (${t.tingkat_revisi})` : ''}`, rows: [], awal: false });
    groups[groups.length - 1].rows.push(t);
  }
  return groups.map((g, i) => {
    const berikutnya = i < groups.length - 1;
    const tampil = berikutnya ? g.rows.filter(t => t.tersedia_at || t.mulai_at || t.selesai_at) : g.rows;
    const tolak = g.rows.find(t => t.keputusan === 'reject');
    return { ...g, rows: tampil, berikutnya, summary: tolak ? `Ditolak ${TAHAP_LABEL[tolak.tahap as keyof typeof TAHAP_LABEL] ?? tolak.tahap} ${fmtJam(tolak.selesai_at)}` : undefined };
  });
}

function SlaPanel({ konten }: { konten: Konten }) {
  const simMs = useSimNow();
  const nowIso = simMs !== null ? new Date(simMs).toISOString() : konten.now;
  if (!konten.plotted_at) {
    const pesan: Record<string, string> = {
      belum_ada_jam_tayang: 'Menunggu Head Digital Marketing menetapkan jam tayang.',
      menunggu_plotting: konten.perlu_plot_ulang
        ? 'Jam tayang berubah dan jadwal lama tidak valid. Head Multimedia perlu melakukan plotting ulang.'
        : 'Jam tayang sudah ditetapkan. Menunggu Head Multimedia melakukan plotting (PIC, bobot, tanggal produksi, jam Manager).',
    };
    return <p className="text-sm text-slate-500">{pesan[konten.workflow_status] ?? 'Konten ini tidak memiliki jadwal SLA (data sebelum fitur Service Level).'}</p>;
  }

  const dijedaSejak = konten.sedang_pause
    ? [...(konten.pauses ?? [])].reverse().find(x => x.status === 'disetujui')?.disetujui_at ?? null
    : null;
  const proj = konten.projection;
  const done = konten.workflow_status === 'done' || konten.workflow_status === 'taken_down';
  const warnings = konten.plotting_warnings ?? [];

  return (
    <div className="space-y-4">
      {done ? (
        <div className={`rounded-lg border px-4 py-3 text-sm ${(konten.kelebihan_tayang_menit ?? 0) > 0 ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
          <p className="font-semibold">
            {(konten.kelebihan_tayang_menit ?? 0) > 0
              ? `Link publikasi diunggah ${fmtDurasi(konten.kelebihan_tayang_menit ?? 0)} setelah jam tayang`
              : 'Link publikasi diunggah sebelum jam tayang'}
          </p>
          <p className="text-xs mt-0.5">Jam tayang {fmtWib(konten.jam_tayang)}. Kelebihan waktu tayang: {konten.kelebihan_tayang_menit ?? 0} menit.</p>
        </div>
      ) : proj ? (
        <div className={`rounded-lg border px-4 py-3 text-sm ${proj.melewatiJamTayang ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-blue-50 border-blue-200 text-blue-900'}`}>
          <p className="font-semibold">
            {proj.melewatiJamTayang
              ? `Estimasi upload selesai ${fmtJam(proj.selesaiUnggah)}, ±${fmtDurasi(proj.kelebihanMenit)} melewati jam tayang ${fmtJam(konten.jam_tayang)}`
              : `Estimasi upload selesai ${fmtJam(proj.selesaiUnggah)}, masih dalam jam tayang ${fmtJam(konten.jam_tayang)}`}
          </p>
          <p className="text-xs mt-1">
            Perkiraan terburuk bila tiap tahap memakai batas penuh: {proj.stages.map(s => `${TAHAP_LABEL[s.tahap as keyof typeof TAHAP_LABEL] ?? s.tahap} ${fmtJam(s.mulai)}-${fmtJam(s.selesai)}`).join(' → ')}.
            Informasi saja: jadwal rencana dan jam tayang tidak berubah.
          </p>
        </div>
      ) : null}

      {(() => {
        // tahap yang melewati batasnya, terpisah dari status tayang konten
        const nowMs = new Date(nowIso).getTime();
        const over = konten.tahap
          .map(t => {
            const label = TAHAP_LABEL[t.tahap as keyof typeof TAHAP_LABEL] ?? t.tahap;
            if (t.selesai_at) return t.hasil === 'over' && (t.over_menit ?? 0) > 0 ? `${label}${t.attempt > 1 && t.tahap !== 'unggah' ? ` (#${t.attempt})` : ''} +${fmtDurasi(t.over_menit ?? 0)}` : null;
            const acuan = waktuAcuanSla(t.tahap, new Date(nowMs), dijedaSejak).getTime();
            if (t.tersedia_at && t.batas_at && acuan > new Date(t.batas_at).getTime()) {
              return `${label} +${fmtDurasi((acuan - new Date(t.batas_at).getTime()) / 60_000)} (${dijedaSejak && (t.tahap === 'produksi' || t.tahap === 'revisi') ? 'dijeda' : 'berjalan'})`;
            }
            return null;
          })
          .filter((v): v is string => v !== null);
        return over.length > 0 ? (
          <p className="text-sm text-red-700"><span className="font-semibold">Tahap Over:</span> {over.join(', ')}.</p>
        ) : (
          <p className="text-sm text-slate-500"><span className="font-semibold">Tahap Over:</span> tidak ada.</p>
        );
      })()}

      {warnings.length > 0 && (
        <div className="space-y-1.5">
          {warnings.map(w => <p key={w} className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Peringatan plotting: {w}</p>)}
        </div>
      )}

      <div className="space-y-3">
        {buildRounds(konten.tahap).map(g => (
          <RoundGroup
            dijedaSejak={dijedaSejak}
            key={g.title}
            title={g.title}
            summary={g.berikutnya ? g.summary : undefined}
            rows={g.rows}
            now={nowIso}
            rencana={g.awal}
            defaultOpen={!g.berikutnya}
          />
        ))}
        {konten.tahap.some(t => t.tahap === 'unggah') && (
          <RoundGroup dijedaSejak={dijedaSejak} title="Publikasi" rows={konten.tahap.filter(t => t.tahap === 'unggah')} now={nowIso} rencana defaultOpen />
        )}
      </div>
      <p className="text-xs text-slate-400">Waktu simulasi {fmtWib(nowIso)}. Jam SLA approver dihitung sejak konten tersedia untuknya, tidak lebih awal dari jadwal rencana tahap itu. Rencana hanya ada pada pengerjaan awal dan publikasi; putaran revisi tidak punya rencana.</p>
    </div>
  );
}

export default function KontenDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const backTo = searchParams.get('from') === 'tugas' ? '/tugas' : '/konten';
  const [konten, setKonten] = useState<Konten | null>(null);
  const simMs = useSimNow();
  const [role, setRole] = useState('');
  const [userId, setUserId] = useState('');
  const [approveLoading, setApproveLoading] = useState(false);

  const [rejectModal, setRejectModal] = useState(false);
  const [rejectAlasan, setRejectAlasan] = useState('');
  const [rejectFoto, setRejectFoto] = useState('');
  const [rejectLoading, setRejectLoading] = useState(false);
  const [rejectTingkat, setRejectTingkat] = useState('');
  const [reschedOpen, setReschedOpen] = useState(false);
  const [pauseOpen, setPauseOpen] = useState(false);
  const { dialog, konfirmasi, info } = useDialog();
  const [mulaiLoading, setMulaiLoading] = useState(false);
  const [mulaiError, setMulaiError] = useState('');
  const [rejectError, setRejectError] = useState('');

  const [submitLink, setSubmitLink] = useState('');
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [expandedStage, setExpandedStage] = useState<number | null>(null);
  const [openFotoKeys, setOpenFotoKeys] = useState<Set<string>>(new Set());

  function toggleFoto(key: string) {
    setOpenFotoKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  const [publikasiLinks, setPublikasiLinks] = useState<Record<number, string>>({});
  const [publikasiLoading, setPublikasiLoading] = useState(false);
  const [publikasiError, setPublikasiError] = useState('');
  const [editPublikasiOpen, setEditPublikasiOpen] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/konten/${id}`);
    if (res.ok) setKonten(await res.json());
    window.dispatchEvent(new Event('konten-changed'));
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useClockRefresh(load);

  useEffect(() => {
    const uid = localStorage.getItem('active_user_id') ?? '';
    setUserId(uid);
    setRole(USER_ROLES[uid] ?? '');
    const handler = () => {
      const uid2 = localStorage.getItem('active_user_id') ?? '';
      setUserId(uid2);
      setRole(USER_ROLES[uid2] ?? '');
    };
    window.addEventListener('user-changed', handler);
    return () => window.removeEventListener('user-changed', handler);
  }, []);

  async function doMulai() {
    const produksi = konten?.tahap.find(t => t.tahap === 'produksi' && t.attempt === 1);
    const peringatan = peringatanMulaiAwal(produksi?.rencana_mulai, simMs !== null ? new Date(simMs).toISOString() : konten?.now);
    if (peringatan && !(await konfirmasi({ judul: 'Mulai Kerjakan', pesan: peringatan, tombol: 'Mulai' }))) return;
    setMulaiLoading(true);
    setMulaiError('');
    const res = await fetch(`/api/konten/${id}/mulai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId }),
    });
    setMulaiLoading(false);
    if (!res.ok) { setMulaiError((await res.json()).error ?? 'Gagal memulai'); return; }
    window.dispatchEvent(new Event('konten-changed'));
    load();
  }

  async function doResume() {
    setMulaiError('');
    const res = await fetch(`/api/konten/${id}/resume`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId }),
    });
    const data = await res.json();
    if (!res.ok) { setMulaiError(data.error ?? 'Gagal Resume'); return; }
    if (data.warnings?.length) void info('Peringatan setelah Resume', data.warnings.join('\n'));
    window.dispatchEvent(new Event('konten-changed'));
    load();
  }

  async function doApprove() {
    setApproveLoading(true);
    try {
      await fetch(`/api/konten/${id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve', alasan: '', approver_user_id: userId }),
      });
      load();
    } finally {
      setApproveLoading(false);
    }
  }

  async function doReject() {
    if (!rejectAlasan.trim()) { setRejectError('Keterangan wajib diisi'); return; }
    if (konten?.plotted_at && !rejectTingkat) { setRejectError('Tingkat revisi wajib dipilih'); return; }
    setRejectLoading(true);
    const res = await fetch(`/api/konten/${id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reject', alasan: rejectAlasan.trim(), foto_revisi: rejectFoto.trim() || null, approver_user_id: userId, tingkat_revisi_id: rejectTingkat ? Number(rejectTingkat) : undefined }),
    });
    setRejectLoading(false);
    if (!res.ok) { setRejectError((await res.json()).error ?? 'Gagal submit'); return; }
    setRejectModal(false);
    setRejectAlasan('');
    setRejectFoto('');
    setRejectTingkat('');
    setRejectError('');
    window.dispatchEvent(new Event('konten-changed'));
    load();
  }

  async function doSubmitLink() {
    if (!submitLink.trim()) { setSubmitError('Link wajib diisi'); return; }
    setSubmitLoading(true);
    const res = await fetch(`/api/konten/${id}/submit-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ link: submitLink.trim(), submitted_by_user_id: userId }),
    });
    setSubmitLoading(false);
    if (!res.ok) { setSubmitError((await res.json()).error ?? 'Gagal submit link'); return; }
    setSubmitLink('');
    setSubmitError('');
    load();
  }

  function buildLinksPayload() {
    return (konten?.platforms ?? []).map(p => ({ platform_id: p.id, link: (publikasiLinks[p.id] ?? '').trim() }));
  }

  async function doUploadPublikasi() {
    setPublikasiLoading(true);
    const res = await fetch(`/api/konten/${id}/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ links: buildLinksPayload(), uploader_user_id: userId }),
    });
    setPublikasiLoading(false);
    if (!res.ok) { setPublikasiError((await res.json()).error ?? 'Gagal upload link'); return; }
    setPublikasiLinks({});
    setPublikasiError('');
    load();
  }

  async function doEditPublikasi() {
    setPublikasiLoading(true);
    const res = await fetch(`/api/konten/${id}/upload`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ links: buildLinksPayload(), uploader_user_id: userId }),
    });
    setPublikasiLoading(false);
    if (!res.ok) { setPublikasiError((await res.json()).error ?? 'Gagal mengedit link'); return; }
    setPublikasiLinks({});
    setPublikasiError('');
    setEditPublikasiOpen(false);
    load();
  }

  if (!konten) return (
    <div className="flex items-center gap-3 text-slate-400 text-sm pt-10">
      <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
      Memuat...
    </div>
  );

  const status = konten.workflow_status;
  const nonSosmed = isNonSosmed(konten.kategori);
  const currentStage = STAGE_BY_ROLE[role];
  const isPendingApprovalForRole = !!currentStage && status === currentStage.pending;
  const isOwnerPic = isPicOf(userId, konten.pic_name);
  const pauseTerbuka = konten.pauses?.find(p => p.status === 'pending_head_multimedia' || p.status === 'pending_manager_smbd');
  const pauseAktif = konten.sedang_pause ? [...(konten.pauses ?? [])].reverse().find(p => p.status === 'disetujui') : undefined;
  const reschedKunci = !!konten.reschedule_terbuka;
  const aksi = {
    workflow_status: status, kategori: konten.kategori, plotted_at: konten.plotted_at, jam_tayang: konten.jam_tayang,
    sedang_pause: konten.sedang_pause, pause_terbuka: !!pauseTerbuka, reschedule_terbuka: reschedKunci,
  };
  const bisaAjukanPause = tampilAjukanPause(aksi, isOwnerPic);
  const bisaAjukanReschedule = tampilAjukanReschedule(aksi, role);
  const canSubmit = isOwnerPic && canSubmitLink(status) && !konten.sedang_pause;
  const lastRejectApproval = [...konten.approvals].reverse().find(a => a.action === 'reject');

  const PENDING_TAHAP_BY_STATUS: Record<string, number> = {
    pending_head_multimedia: 1, pending_head_dm: 2, pending_manager_smbd: 3,
  };
  const pendingTahap = PENDING_TAHAP_BY_STATUS[status] ?? null;
  const decidedSubmissionIds = new Set(konten.approvals.map(a => a.submission_id).filter((id): id is number => id != null));
  const undecidedSubmissions = konten.link_submissions.filter(s => !decidedSubmissionIds.has(s.id));
  const undecidedSubmission = undecidedSubmissions[undecidedSubmissions.length - 1] ?? null;

  const stageSummaries = [1, 2, 3].map(tahap => {
    const decisions = konten.approvals.filter(a => a.tahap === tahap).sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    const attempts: { no: number; submission: LinkSubmission | undefined; decision: Approval | null }[] = decisions.map(d => ({
      no: 0,
      submission: konten.link_submissions.find(s => s.id === d.submission_id),
      decision: d,
    }));
    if (undecidedSubmission && pendingTahap === tahap) {
      attempts.push({ no: 0, submission: undecidedSubmission, decision: null });
    }
    attempts.forEach((a, i) => { a.no = i + 1; });

    const revisiCount = Math.max(0, attempts.length - 1);
    const lastAttempt = attempts[attempts.length - 1];

    let label: string, color: string;
    if (!lastAttempt) { label = 'Belum Diajukan'; color = 'bg-slate-100 text-slate-500'; }
    else if (!lastAttempt.decision) { label = 'Menunggu Review'; color = 'bg-amber-100 text-amber-700'; }
    else if (lastAttempt.decision.action === 'approve') { label = 'Disetujui'; color = 'bg-emerald-100 text-emerald-700'; }
    else { label = 'Ditolak'; color = 'bg-red-100 text-red-700'; }

    return { tahap, label, color, approverLabel: STAGE_LABELS[tahap], attempts, revisiCount };
  });
  const lokasiCount = konten.properti?.length ?? 0;

  const timeline: TimelineEvent[] = [
    ...konten.link_submissions.map((s): TimelineEvent => ({
      key: `s${s.id}`,
      created_at: s.created_at,
      color: 'bg-blue-500',
      badgeLabel: `Submit Link · Tahap ${s.tahap}`,
      badgeClass: 'bg-blue-100 text-blue-700',
      title: `Link diajukan untuk approval ${STAGE_LABELS[s.tahap] ?? ''}`,
      subtitle: `Oleh ${formatUserLabel(s.submitted_by_name)}`,
      note: s.link,
    })),
    ...konten.uploads.filter(u => u.tipe === 'sosmed').map((u): TimelineEvent => ({
      key: `u${u.id}`,
      created_at: u.created_at,
      color: 'bg-violet-500',
      badgeLabel: 'Upload Link Publikasi',
      badgeClass: 'bg-violet-100 text-violet-700',
      title: 'Link publikasi diupload',
      subtitle: `Oleh ${formatUserLabel(u.uploader_name)}`,
    })),
    ...konten.approvals.map((a): TimelineEvent => ({
      key: `a${a.id}`,
      created_at: a.created_at,
      color: a.action === 'approve' ? 'bg-emerald-500' : 'bg-red-500',
      badgeLabel: `${a.action === 'approve' ? 'Disetujui' : 'Ditolak'} · ${STAGE_LABELS[a.tahap ?? 0] ?? a.tipe}`,
      badgeClass: a.action === 'approve' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700',
      title: a.action === 'approve' ? 'Approval disetujui' : 'Approval ditolak, perlu revisi',
      subtitle: `Oleh ${formatUserLabel(a.approver_name)}`,
      note: a.alasan || undefined,
      foto: a.foto_revisi,
    })),
  ].sort((x, y) => new Date(x.created_at).getTime() - new Date(y.created_at).getTime());

  const latestLinkSubmission = [...konten.link_submissions].reverse()[0];
  const firstLinkSubmission = [...konten.link_submissions].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())[0];

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div>
        <button onClick={() => router.push(backTo)} className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 mb-3 cursor-pointer">
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          Kembali
        </button>
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Detail Konten</h1>
            <p className="text-sm text-slate-400 mt-0.5">
              Informasi lengkap jadwal konten, lokasi tayang, PIC, target insight, dan riwayat perubahan.
            </p>
          </div>
          <div className="flex gap-2 shrink-0 flex-wrap justify-end">
            {!nonSosmed && !reschedKunci && role === 'head_dm' && ['belum_ada_jam_tayang', 'menunggu_plotting', 'to_do'].includes(status) && (
              <button
                onClick={() => router.push(`/konten/${id}/jam-tayang`)}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 transition-colors cursor-pointer"
              >
                {konten.jam_tayang ? 'Ubah Jam Tayang' : 'Set Jam Tayang'}
              </button>
            )}
            {!nonSosmed && !reschedKunci && role === 'head_multimedia' && ['menunggu_plotting', 'to_do'].includes(status) && (
              <button
                onClick={() => router.push(`/konten/${id}/plotting`)}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 transition-colors cursor-pointer"
              >
                {status === 'to_do' ? 'Ubah Plotting' : 'Plotting Staff'}
              </button>
            )}
            {status === 'to_do' && isOwnerPic && !reschedKunci && (
              <button
                onClick={doMulai}
                disabled={mulaiLoading}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition-colors cursor-pointer"
              >
                {mulaiLoading ? 'Memulai...' : 'Mulai Kerjakan'}
              </button>
            )}
            {bisaAjukanReschedule && (
              <button
                onClick={() => setReschedOpen(true)}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200 transition-colors cursor-pointer"
              >
                Ajukan Reschedule
              </button>
            )}
            {bisaAjukanPause && (
              <button
                onClick={() => setPauseOpen(true)}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors cursor-pointer"
              >
                Ajukan Pause
              </button>
            )}
            {isOwnerPic && konten.sedang_pause && (
              <button
                onClick={doResume}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
              >
                Resume
              </button>
            )}
            {canEditKonten(status) && (
              <button
                onClick={() => router.push(`/konten/${id}/edit`)}
                className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
              >
                Edit
              </button>
            )}
            {canDeleteKonten(status) && (
              <button
                onClick={async () => {
                  if (!(await konfirmasi({ judul: 'Hapus konten ini?', pesan: 'Tindakan ini tidak bisa dibatalkan.', tombol: 'Hapus', bahaya: true }))) return;
                  await fetch(`/api/konten/${id}`, { method: 'DELETE' });
                  router.push('/konten');
                }}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 transition-colors cursor-pointer"
              >
                Hapus
              </button>
            )}
          </div>
        </div>
      </div>

      {mulaiError && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{mulaiError}</p>}
      {reschedKunci && (
        <p className="text-sm text-violet-800 bg-violet-50 border border-violet-200 rounded-lg px-3 py-2">
          Reschedule menunggu keputusan Manager BDSM (diajukan {konten.reschedule_terbuka!.requester_nama ?? '-'}). Alasan: {konten.reschedule_terbuka!.alasan}. Selama menunggu, Mulai serta perubahan Jam Tayang dan plotting dikunci.
        </p>
      )}
      {reschedOpen && <RescheduleForm kontenId={Number(id)} userId={userId} onCancel={() => setReschedOpen(false)} onDone={() => { setReschedOpen(false); load(); }} />}
      {pauseOpen && (
        <PauseModal
          kontenId={Number(id)}
          userId={userId}
          judul={konten.materi ?? konten.judul}
          onClose={() => setPauseOpen(false)}
          onDone={() => { setPauseOpen(false); load(); }}
        />
      )}
      {dialog}
      {pauseAktif && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          Konten dijeda (Pause) sejak {pauseAktif.disetujui_at ? fmtJam(pauseAktif.disetujui_at) : '-'}. Waktu produksi dibekukan, {(pauseAktif.sisa_menit ?? 0) < 0 ? 'sudah' : 'sisa'} {fmtSisaProduksi(pauseAktif.sisa_menit ?? 0)}. Alasan: {pauseAktif.alasan}
        </p>
      )}
      {pauseTerbuka && (
        <p className="text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
          Permintaan Pause menunggu {pauseTerbuka.status === 'pending_head_multimedia' ? 'Head Multimedia' : 'Manager BDSM'}. Alasan: {pauseTerbuka.alasan}
        </p>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard
          label="Kode"
          value={formatKontenKode(konten)}
          iconBg="bg-red-50" iconColor="text-red-500"
          icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" /></svg>}
        />
        <SummaryCard
          label={nonSosmed ? 'Tanggal Target' : 'Tanggal & Jam Tayang'}
          value={nonSosmed ? formatDateDMY(konten.tanggal_tayang) : konten.jam_tayang ? `${formatDateDMY(konten.tanggal_tayang)} ${fmtJam(konten.jam_tayang)}` : `${formatDateDMY(konten.tanggal_tayang)} (jam belum diset)`}
          iconBg="bg-blue-50" iconColor="text-blue-500"
          icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>}
        />
        <SummaryCard
          label="Akun"
          value={konten.akun_nama || '-'}
          iconBg="bg-sky-50" iconColor="text-sky-500"
          icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>}
        />
        <SummaryCard
          label="Lokasi"
          value={lokasiCount > 0 ? `${lokasiCount} Properti` : (LOKASI_TYPE_LABELS[konten.tipe_lokasi] ?? '-')}
          iconBg="bg-emerald-50" iconColor="text-emerald-500"
          icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Left column */}
        <div className="lg:col-span-2 space-y-5">
          <Section title="Informasi Dasar" icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}>
            <div className="grid grid-cols-2 gap-x-8 gap-y-4">
              <Detail label="Tanggal Produksi" value={formatDateDMY(konten.tanggal_produksi)} />
              <Detail label="Kategori Konten" value={KATEGORI_LABEL[normKategori(konten.kategori)]} />
              {nonSosmed ? (
                <Detail label="Tanggal Target" value={formatDateDMY(konten.tanggal_tayang)} />
              ) : (
                <>
                  <Detail label="Tanggal Tayang" value={formatDateDMY(konten.tanggal_tayang)} />
                  <Detail label="Jam Tayang (WIB)" value={konten.jam_tayang ? fmtJam(konten.jam_tayang) : null} />
                  <Detail label="Bobot Task" value={konten.bobot ? `${konten.bobot.bobot === 'major' ? 'Major' : 'Minor'} (${fmtDurasi(konten.bobot.durasi_menit)})` : null} />
                  <Detail label="Jam Approval Manager" value={konten.jam_manager ? fmtJam(konten.jam_manager) : null} />
                </>
              )}
              <Detail label="Akun" value={konten.akun_nama} />
              <Detail label="Jenis Konten" value={konten.jenis_konten_nama} />
              <Detail label="Konten" value={konten.tipe_konten_nama} />
              <Detail label="Tipe Lokasi" value={LOKASI_TYPE_LABELS[konten.tipe_lokasi] ?? konten.tipe_lokasi} />
            </div>
          </Section>

          <Section title="Platform, PIC, dan Target" icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              <div>
                <p className="text-slate-400 text-xs uppercase tracking-wide font-semibold mb-2">Platform</p>
                {konten.platform_nama ? (
                  <div className="flex flex-wrap gap-1.5">
                    {konten.platform_nama.split(', ').map(p => (
                      <span key={p} className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-sky-50 text-sky-700 border border-sky-200">{p}</span>
                    ))}
                  </div>
                ) : <span className="text-slate-400 text-sm">-</span>}
              </div>
              <div>
                <p className="text-slate-400 text-xs uppercase tracking-wide font-semibold mb-2">PIC</p>
                {konten.pics?.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {konten.pics.map(p => (
                      <span key={p.id} className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">{formatPicLabel(p.nama)}</span>
                    ))}
                  </div>
                ) : <span className="text-slate-400 text-sm">Diisi saat plotting</span>}
              </div>
              <div>
                <p className="text-slate-400 text-xs uppercase tracking-wide font-semibold mb-2">Target Insight</p>
                {konten.target_insights?.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {konten.target_insights.map(ti => (
                      <span key={ti.id} className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">{ti.nama}</span>
                    ))}
                  </div>
                ) : <span className="text-slate-400 text-sm">-</span>}
              </div>
            </div>
          </Section>

          <Section
            title="Lokasi Tayang"
            icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>}
            right={<span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-100 rounded-full px-2.5 py-1">{lokasiCount} Properti</span>}
          >
            {konten.tipe_lokasi === 'global' && (
              <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 text-blue-700 text-sm rounded-lg px-3 py-2.5 mb-3">
                <svg className="w-4 h-4 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                <span>Tipe Lokasi: <strong>Global</strong> — konten ini ditayangkan untuk semua properti aktif.</span>
              </div>
            )}
            {konten.tipe_lokasi === 'kota' && (
              <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 text-blue-700 text-sm rounded-lg px-3 py-2.5 mb-3">
                <svg className="w-4 h-4 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                <span>Tipe Lokasi: <strong>Kota</strong> — konten ini ditayangkan untuk semua properti di kota <strong>{konten.lokasi_kota}</strong>.</span>
              </div>
            )}
            {konten.properti?.length > 0 ? (
              <div className="overflow-hidden rounded-lg border border-slate-200">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-blue-900 text-white text-left">
                      <th className="px-3 py-2 font-semibold text-xs uppercase tracking-wide w-10">No</th>
                      <th className="px-3 py-2 font-semibold text-xs uppercase tracking-wide">Property</th>
                      <th className="px-3 py-2 font-semibold text-xs uppercase tracking-wide">Kota</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {konten.properti.map((p, i) => (
                      <tr key={p.id}>
                        <td className="px-3 py-2 text-slate-500">{i + 1}</td>
                        <td className="px-3 py-2 font-medium text-slate-800">{p.nama}</td>
                        <td className="px-3 py-2 text-slate-600">{p.kota}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : konten.tipe_lokasi !== 'global' && konten.tipe_lokasi !== 'kota' ? (
              <div className="text-center py-6 text-slate-400 text-sm">
                <svg className="w-8 h-8 mx-auto mb-2 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.828 0l-4.243-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                Tidak ada lokasi tayang
              </div>
            ) : null}
          </Section>

          <Section title="Produksi & Materi" icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" /></svg>}>
            <div className="space-y-4">
              <div className="bg-slate-50 border border-slate-100 rounded-lg p-3.5">
                <p className="text-slate-400 text-xs uppercase tracking-wide font-semibold mb-1.5">Referensi Konten</p>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{konten.referensi_konten || '-'}</p>
              </div>

              <div className="bg-slate-50 border border-slate-100 rounded-lg p-3.5">
                <p className="text-slate-400 text-xs uppercase tracking-wide font-semibold mb-1.5">Materi</p>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{konten.materi || '-'}</p>
              </div>

              {firstLinkSubmission && (
                <div className="bg-slate-50 border border-slate-100 rounded-lg p-3.5">
                  <p className="text-slate-400 text-xs uppercase tracking-wide font-semibold mb-1.5">Link Pengerjaan Awal</p>
                  <a
                    href={firstLinkSubmission.link.startsWith('http') ? firstLinkSubmission.link : `https://${firstLinkSubmission.link}`}
                    target="_blank" rel="noopener noreferrer"
                    className="text-blue-600 hover:underline text-sm flex items-center gap-1 break-all"
                  >
                    🔗 {firstLinkSubmission.link}
                  </a>
                  <p className="text-slate-400 text-xs mt-1">Tahap {firstLinkSubmission.tahap} · {STAGE_LABELS[firstLinkSubmission.tahap]} · oleh {formatUserLabel(firstLinkSubmission.submitted_by_name)}</p>
                </div>
              )}

              {(() => {
                const platformsWithLink = konten.platforms.filter(p => p.link_upload);
                const hasPublikasi = platformsWithLink.length > 0;
                return (hasPublikasi || latestLinkSubmission || canSubmit) && (
                <div className="bg-slate-50 border border-slate-100 rounded-lg p-3.5">
                  <p className="text-slate-400 text-xs uppercase tracking-wide font-semibold mb-1.5">
                    {hasPublikasi ? 'Link Publikasi' : isRejectedStatus(status) ? 'Link Pengerjaan Revisi' : 'Link Pengerjaan'}
                  </p>
                  {hasPublikasi ? (
                    <div className="space-y-1">
                      {platformsWithLink.map(p => (
                        <div key={p.id} className="text-sm flex items-start gap-1.5">
                          <strong className="text-slate-700 shrink-0">{p.nama}:</strong>
                          <a
                            href={p.link_upload!.startsWith('http') ? p.link_upload! : `https://${p.link_upload}`}
                            target="_blank" rel="noopener noreferrer"
                            className="text-blue-600 hover:underline break-all"
                          >
                            🔗 {p.link_upload}
                          </a>
                        </div>
                      ))}
                    </div>
                  ) : isRejectedStatus(status) ? (
                    <p className="text-sm text-slate-400 italic">Belum Mengumpulkan Revisi</p>
                  ) : latestLinkSubmission ? (
                    <>
                      <a
                        href={latestLinkSubmission.link.startsWith('http') ? latestLinkSubmission.link : `https://${latestLinkSubmission.link}`}
                        target="_blank" rel="noopener noreferrer"
                        className="text-blue-600 hover:underline text-sm flex items-center gap-1 break-all"
                      >
                        🔗 {latestLinkSubmission.link}
                      </a>
                      <p className="text-slate-400 text-xs mt-1">Tahap {latestLinkSubmission.tahap} · {STAGE_LABELS[latestLinkSubmission.tahap]} · oleh {formatUserLabel(latestLinkSubmission.submitted_by_name)}</p>
                    </>
                  ) : (
                    <p className="text-sm text-slate-400">Belum ada link yang diajukan.</p>
                  )}

                  {canSubmit && (
                    <div className="mt-3 pt-3 border-t border-slate-200">
                      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
                        {isRejectedStatus(status) ? 'Submit Ulang Link Hasil Revisi' : isPendingApprovalStatus(status) ? 'Edit Link yang Diajukan' : 'Submit Link untuk Approval'}
                      </label>
                      <p className="text-xs text-slate-400 mb-2">
                        {isPendingApprovalStatus(status)
                          ? 'Mengganti link ini tidak dihitung sebagai percobaan/revisi baru, selama belum ada keputusan approval.'
                          : <>Link akan tercatat di tabel &quot;Ringkasan Approval per Tahap&quot; di bawah.</>}
                      </p>
                      {submitError && (
                        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-2">{submitError}</p>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="url"
                          className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          value={submitLink}
                          onChange={e => setSubmitLink(e.target.value)}
                          placeholder="https://..."
                        />
                        <button
                          onClick={doSubmitLink}
                          disabled={submitLoading}
                          className="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          {submitLoading ? 'Mengirim...' : 'Submit'}
                        </button>
                      </div>
                    </div>
                  )}

                  {status === 'waiting_publish' && role === 'tim_sosmed' && (
                    <div className="mt-3 pt-3 border-t border-slate-200">
                      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
                        Upload Link Publikasi
                      </label>
                      {publikasiError && (
                        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-2">{publikasiError}</p>
                      )}
                      <div className="space-y-2">
                        {konten.platforms.map(p => (
                          <div key={p.id}>
                            <label className="block text-xs text-slate-500 mb-1">Link Publikasi - {p.nama}</label>
                            <input
                              type="url"
                              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                              value={publikasiLinks[p.id] ?? ''}
                              onChange={e => setPublikasiLinks(prev => ({ ...prev, [p.id]: e.target.value }))}
                              placeholder="https://..."
                            />
                          </div>
                        ))}
                        <button
                          onClick={doUploadPublikasi}
                          disabled={publikasiLoading}
                          className="px-4 py-2 text-sm font-semibold rounded-lg bg-violet-600 hover:bg-violet-700 text-white disabled:opacity-50 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          {publikasiLoading ? 'Mengirim...' : 'Submit'}
                        </button>
                      </div>
                    </div>
                  )}

                  {status === 'done' && role === 'tim_sosmed' && hasPublikasi && (
                    <div className="mt-3 pt-3 border-t border-slate-200">
                      {editPublikasiOpen ? (
                        <>
                          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
                            Edit Link Publikasi
                          </label>
                          {publikasiError && (
                            <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-2">{publikasiError}</p>
                          )}
                          <div className="space-y-2">
                            {konten.platforms.map(p => (
                              <div key={p.id}>
                                <label className="block text-xs text-slate-500 mb-1">Link Publikasi - {p.nama}</label>
                                <input
                                  type="url"
                                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                  value={publikasiLinks[p.id] ?? ''}
                                  onChange={e => setPublikasiLinks(prev => ({ ...prev, [p.id]: e.target.value }))}
                                  placeholder="https://..."
                                />
                              </div>
                            ))}
                            <div className="flex gap-2">
                              <button
                                onClick={doEditPublikasi}
                                disabled={publikasiLoading}
                                className="px-4 py-2 text-sm font-semibold rounded-lg bg-violet-600 hover:bg-violet-700 text-white disabled:opacity-50 cursor-pointer transition-colors whitespace-nowrap"
                              >
                                {publikasiLoading ? 'Menyimpan...' : 'Simpan'}
                              </button>
                              <button
                                onClick={() => { setEditPublikasiOpen(false); setPublikasiLinks({}); setPublikasiError(''); }}
                                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors"
                              >
                                Batal
                              </button>
                            </div>
                          </div>
                        </>
                      ) : (
                        <button
                          onClick={() => {
                            setEditPublikasiOpen(true);
                            setPublikasiLinks(Object.fromEntries(konten.platforms.map(p => [p.id, p.link_upload ?? ''])));
                            setPublikasiError('');
                          }}
                          className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                        >
                          Edit Link Publikasi
                        </button>
                      )}
                    </div>
                  )}
                </div>
                );
              })()}

              <div className="bg-slate-50 border border-slate-100 rounded-lg p-3.5">
                <p className="text-slate-400 text-xs uppercase tracking-wide font-semibold mb-1.5">Catatan</p>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{konten.catatan || '-'}</p>
              </div>

              {lastRejectApproval && isRejectedStatus(status) && (
                <div className="bg-red-50 border border-red-100 rounded-lg p-3.5">
                  <p className="text-red-500 text-xs uppercase tracking-wide font-semibold mb-1.5">
                    Keterangan Revisi dari {STAGE_LABELS[lastRejectApproval.tahap ?? 0] ?? 'Approver'}
                  </p>
                  <p className="text-sm text-red-700">{lastRejectApproval.alasan}</p>
                  {lastRejectApproval.foto_revisi && (
                    lastRejectApproval.foto_revisi.startsWith('data:') ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={lastRejectApproval.foto_revisi} alt="Foto revisi" className="mt-2 max-h-40 rounded-lg border border-red-200" />
                    ) : (
                      <p className="text-xs text-red-500 mt-1 break-all">📷 {lastRejectApproval.foto_revisi}</p>
                    )
                  )}
                </div>
              )}

            </div>
          </Section>

          {!nonSosmed && <Section title="Service Level" icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}>
            <SlaPanel konten={konten} />
          </Section>}

          <Section title="Ringkasan Approval per Tahap" icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>}>
            <div className="overflow-hidden rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-blue-900 text-white text-left">
                    <th className="px-3 py-2 font-semibold text-xs uppercase tracking-wide w-14">Tahap</th>
                    <th className="px-3 py-2 font-semibold text-xs uppercase tracking-wide">Approver</th>
                    <th className="px-3 py-2 font-semibold text-xs uppercase tracking-wide">Total Revisi</th>
                    <th className="px-3 py-2 font-semibold text-xs uppercase tracking-wide">Status</th>
                    <th className="px-3 py-2 font-semibold text-xs uppercase tracking-wide w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stageSummaries.map(s => {
                    const isOpen = expandedStage === s.tahap;
                    const hasAttempts = s.attempts.length > 0;
                    return (
                      <Fragment key={s.tahap}>
                        <tr
                          onClick={() => hasAttempts && setExpandedStage(isOpen ? null : s.tahap)}
                          className={hasAttempts ? 'cursor-pointer hover:bg-slate-50' : ''}
                        >
                          <td className="px-3 py-2.5 text-slate-500 align-top">{s.tahap}</td>
                          <td className="px-3 py-2.5 text-slate-700 font-medium align-top whitespace-nowrap">{s.approverLabel}</td>
                          <td className="px-3 py-2.5 align-top whitespace-nowrap">
                            {s.revisiCount > 0 ? <span className="text-red-600 font-semibold">{s.revisiCount}</span> : <span className="text-slate-400">-</span>}
                          </td>
                          <td className="px-3 py-2.5 align-top whitespace-nowrap">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${s.color}`}>{s.label}</span>
                          </td>
                          <td className="px-3 py-2.5 align-top text-slate-400">
                            {hasAttempts && (
                              <svg className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                              </svg>
                            )}
                          </td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={5} className="px-3 py-3 bg-slate-50">
                              <div className="space-y-2.5">
                                {s.attempts.map(a => (
                                  <div key={a.submission?.id ?? a.no} className="bg-white border border-slate-200 rounded-lg px-3 py-2.5">
                                    <div className="flex items-center justify-between gap-2 flex-wrap">
                                      <span className="text-xs font-semibold text-slate-500">Percobaan {a.no}</span>
                                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                                        !a.decision ? 'bg-amber-100 text-amber-700'
                                        : a.decision.action === 'approve' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'
                                      }`}>
                                        {!a.decision ? 'Menunggu Review' : a.decision.action === 'approve' ? 'Disetujui' : 'Ditolak'}
                                      </span>
                                    </div>
                                    {a.submission && (
                                      <>
                                        <a
                                          href={a.submission.link.startsWith('http') ? a.submission.link : `https://${a.submission.link}`}
                                          target="_blank" rel="noopener noreferrer"
                                          className="text-blue-600 hover:underline text-sm flex items-center gap-1 break-all mt-1"
                                        >
                                          🔗 {a.submission.link}
                                        </a>
                                        <p className="text-slate-400 text-xs mt-1">
                                          Diajukan {formatDateTime(a.submission.created_at)} oleh {formatUserLabel(a.submission.submitted_by_name)}
                                        </p>
                                      </>
                                    )}
                                    {a.decision && (
                                      <p className="text-slate-400 text-xs">
                                        {a.decision.action === 'approve' ? 'Disetujui' : 'Ditolak'} {formatDateTime(a.decision.created_at)} oleh {formatUserLabel(a.decision.approver_name)}
                                      </p>
                                    )}
                                    {a.decision?.action === 'reject' && (
                                      <div className="mt-1.5 pt-1.5 border-t border-slate-100">
                                        <p className="text-sm text-red-600">{a.decision.alasan}</p>
                                        {a.decision.foto_revisi && (
                                          a.decision.foto_revisi.startsWith('data:') ? (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img src={a.decision.foto_revisi} alt="Foto revisi" className="mt-1.5 max-h-32 rounded-lg border border-slate-200" />
                                          ) : (
                                            <a href={a.decision.foto_revisi.startsWith('http') ? a.decision.foto_revisi : `https://${a.decision.foto_revisi}`} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:underline">
                                              📷 Lihat Foto
                                            </a>
                                          )
                                        )}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>

          {pauseTerbuka && tampilKeputusanPause(pauseTerbuka.status, role) && (
            <KeputusanPermintaan key={`pause-${pauseTerbuka.id}-${pauseTerbuka.status}`} jenis="pause" permintaanId={pauseTerbuka.id} userId={userId} onDone={load} />
          )}
          {konten.reschedule_terbuka && tampilKeputusanReschedule(reschedKunci, role) && (
            <KeputusanPermintaan key={`reschedule-${konten.reschedule_terbuka.id}`} jenis="reschedule" permintaanId={konten.reschedule_terbuka.id} userId={userId} onDone={load} />
          )}

          {isPendingApprovalForRole && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex justify-end gap-2">
              <button
                onClick={() => { setRejectModal(true); setRejectAlasan(''); setRejectFoto(''); setRejectTingkat(''); setRejectError(''); }}
                className="flex items-center gap-1.5 px-4 py-2 bg-red-50 hover:bg-red-100 border border-red-300 text-red-600 text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                Tolak / Minta Revisi
              </button>
              <button
                onClick={doApprove}
                disabled={approveLoading}
                className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg disabled:opacity-50 transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                {approveLoading ? 'Menyimpan...' : `Approve (${currentStage?.label ?? ''})`}
              </button>
            </div>
          )}
        </div>

        {/* Right sidebar */}
        <div className="space-y-5">
          {/* Status card */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <svg className="w-4 h-4 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M3 21v-4m0 0V5a2 2 0 012-2h6.5l1 1H21l-3 6 3 6h-8.5l-1-1H5a2 2 0 00-2 2zm9-13.5V9" /></svg>
                Status
              </h2>
            </div>
            <div className="p-5 text-center">
              <StatusBadge status={status} />
              <p className="text-slate-400 text-xs mt-3">Status terakhir dari jadwal konten ini.</p>
              {isRejectedStatus(status) && lastRejectApproval && (
                <div className="mt-3 text-left bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
                  <p className="text-xs font-semibold text-red-700 mb-0.5">Perlu Revisi ({STAGE_LABELS[lastRejectApproval.tahap ?? 0]}):</p>
                  <p className="text-xs text-red-600">{lastRejectApproval.alasan}</p>
                </div>
              )}
            </div>
          </div>

          {/* Ringkasan Data */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <svg className="w-4 h-4 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                Ringkasan Data
              </h2>
            </div>
            <div className="p-5 space-y-2.5 text-sm">
              <div className="flex justify-between gap-3 pb-2.5 border-b border-slate-50">
                <span className="text-slate-400">Dibuat Pada</span>
                <span className="font-medium text-slate-700 text-right">{konten.created_at ? formatDateTime(konten.created_at) : '-'}</span>
              </div>
              <div className="flex justify-between gap-3 pb-2.5 border-b border-slate-50">
                <span className="text-slate-400">PIC</span>
                <span className="font-medium text-slate-700 text-right">{formatPicLabel(konten.pic_name)}</span>
              </div>
              <div className="flex justify-between gap-3 pb-2.5 border-b border-slate-50">
                <span className="text-slate-400">Total Platform</span>
                <span className="font-medium text-slate-700">{konten.platform_nama ? konten.platform_nama.split(', ').length : 0}</span>
              </div>
              <div className="flex justify-between gap-3 pb-2.5 border-b border-slate-50">
                <span className="text-slate-400">Total Aksi</span>
                <span className="font-medium text-slate-700">{timeline.length}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-400">Total Revisi</span>
                <span className="font-medium text-slate-700">{stageSummaries.reduce((sum, s) => sum + s.revisiCount, 0)}</span>
              </div>
            </div>
          </div>

          {/* Riwayat Aksi timeline */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <svg className="w-4 h-4 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                Riwayat Aksi
              </h2>
              <span className="text-xs font-semibold text-slate-500 bg-slate-100 rounded-full px-2 py-0.5">{timeline.length}</span>
            </div>
            <div className="p-5">
              {timeline.length > 0 ? (
                <div className="space-y-0">
                  {timeline.map((ev, i) => (
                    <div key={ev.key} className={`relative pl-5 ${i !== timeline.length - 1 ? 'pb-4 border-l-2 border-slate-100' : ''}`}>
                      <span className={`absolute -left-[5px] top-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-white ${ev.color}`} />
                      <div className="bg-slate-50 border border-slate-100 rounded-lg p-3">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${ev.badgeClass}`}>{ev.badgeLabel}</span>
                          <span className="text-xs text-slate-400">{formatDateTime(ev.created_at)}</span>
                        </div>
                        <p className="text-sm font-medium text-slate-700">{ev.title}</p>
                        <p className="text-xs text-slate-400 mt-0.5">{ev.subtitle}</p>
                        {ev.note && (
                          <div className="mt-2 bg-amber-50 border-l-2 border-amber-400 rounded px-2.5 py-1.5">
                            <p className="text-xs text-amber-700 italic">&quot;{ev.note}&quot;</p>
                          </div>
                        )}
                        {ev.foto && (
                          <div className="mt-1.5">
                            <button
                              onClick={() => toggleFoto(ev.key)}
                              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                            >
                              📷 {openFotoKeys.has(ev.key) ? 'Sembunyikan Gambar' : 'Lihat Gambar'}
                            </button>
                            {openFotoKeys.has(ev.key) && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={ev.foto} alt="Foto revisi" className="mt-1.5 max-h-40 rounded-lg border border-slate-200" />
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-6 text-slate-400 text-sm">
                  <svg className="w-8 h-8 mx-auto mb-2 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                  Belum ada riwayat approval
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Reject Modal */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" onClick={() => setRejectModal(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Tolak / Minta Revisi</h2>
            {rejectError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{rejectError}</p>
            )}
            {konten.plotted_at && (
              <div className="mb-4">
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Tingkat Revisi <span className="text-red-500">*</span>
                </label>
                <select
                  className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  value={rejectTingkat}
                  onChange={e => setRejectTingkat(e.target.value)}
                >
                  <option value="">-- Pilih --</option>
                  {konten.tingkat_revisi_options.map(t => (
                    <option key={t.id} value={t.id}>{t.tingkat} ({fmtDurasi(t.durasi_menit)})</option>
                  ))}
                </select>
                <p className="text-xs text-slate-400 mt-1">Menentukan batas waktu revisi PIC. Durasi diambil dari Master Durasi Revisi.</p>
              </div>
            )}
            <div className="mb-4">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Keterangan Revisi <span className="text-red-500">*</span>
              </label>
              <textarea
                className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-shadow"
                rows={3}
                value={rejectAlasan}
                onChange={e => setRejectAlasan(e.target.value)}
                placeholder="Jelaskan bagian yang perlu direvisi..."
                autoFocus
              />
            </div>
            <div className="mb-4">
              <label className="block text-sm font-medium text-slate-700 mb-1.5">
                Foto Revisi <span className="text-slate-400 font-normal text-xs">(opsional)</span>
              </label>
              <input
                type="file"
                accept="image/*"
                className="w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200 cursor-pointer"
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (!file) { setRejectFoto(''); return; }
                  const reader = new FileReader();
                  reader.onload = () => setRejectFoto(typeof reader.result === 'string' ? reader.result : '');
                  reader.readAsDataURL(file);
                }}
              />
              {rejectFoto && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={rejectFoto} alt="Preview foto revisi" className="mt-2 max-h-32 rounded-lg border border-slate-200" />
              )}
            </div>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setRejectModal(false)}
                className="px-4 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors"
              >
                Batal
              </button>
              <button
                onClick={doReject}
                disabled={rejectLoading}
                className="px-4 py-2 text-sm font-semibold rounded-lg bg-red-500 hover:bg-red-600 text-white disabled:opacity-50 cursor-pointer transition-colors"
              >
                {rejectLoading ? 'Menyimpan...' : 'Konfirmasi Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
