'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import StatusBadge from '../../components/StatusBadge';
import CancelModal from '../../components/CancelModal';
import ApprovalSummary, { SnapshotButton, SnapshotPanel, type Attempt, type Snapshot, type Stage } from '../../components/ApprovalSummary';
import { toast } from '../../components/Toast';
import { formatPicLabel, formatUserLabel, formatKontenKode, USER_NAMES, STAGE_BY_ROLE, canSubmitLink, canEditKonten, canDeleteKonten, canCancelKonten, isRejectedStatus, isPendingApprovalStatus } from '@/lib/pic-utils';
import { USER_ROLES, USERS, STAGES, TAHAP_LABELS as STAGE_LABELS, PENDING_IDE, REJECTED_IDE, stepTitle, statusStepTitle } from '@/lib/workflow';

const LOKASI_TYPE_LABELS: Record<string, string> = {
  lokasi: 'Lokasi',
  segmented: 'Segmented',
  kota: 'Kota',
  global: 'Global',
};

type Properti = { id: number; nama: string; kota: string };
type Upload = { id: number; tipe: string; bukti: string; uploader_name: string; created_at: string };
type Approval = { id: number; tipe: string; tahap: number | null; submission_id: number | null; action: string; fase: 'ide' | 'hasil'; alasan: string; foto_revisi: string | null; approver_name: string; approver_user_id: number; snapshot: Snapshot; created_at: string };
type LinkSubmission = { id: number; tahap: number; link: string; submitted_by_name: string; created_at: string };
type TargetInsight = { id: number; nama: string };
type KontenPlatform = { id: number; nama: string; link_upload: string | null };
type Konten = {
  id: number; judul: string; tanggal_tayang: string; tanggal_produksi: string;
  workflow_status: string; created_at: string;
  pic_name: string; akun_nama: string; platform_nama: string; jenis_konten_nama: string;
  tipe_konten_nama: string;
  target_insights: TargetInsight[];
  tipe_lokasi: string; lokasi_kota: string;
  catatan: string; referensi_konten: string; materi: string; link_konten: string | null;
  properti: Properti[]; uploads: Upload[]; approvals: Approval[]; link_submissions: LinkSubmission[];
  platforms: KontenPlatform[];
  created_by: number | null;
  logs: { id: number; aksi: string; catatan: string | null; user_name: string; created_at: string }[];
};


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
  snapshot?: Snapshot;
};

export default function KontenDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const backTo = searchParams.get('from') === 'tugas' ? '/tugas' : '/konten';
  const [konten, setKonten] = useState<Konten | null>(null);
  const [role, setRole] = useState('');
  const [userId, setUserId] = useState('');
  const [approveLoading, setApproveLoading] = useState(false);

  const [rejectModal, setRejectModal] = useState(false);
  const [rejectAlasan, setRejectAlasan] = useState('');
  const [rejectFoto, setRejectFoto] = useState('');
  const [rejectLoading, setRejectLoading] = useState(false);
  const [rejectError, setRejectError] = useState('');

  const [submitLink, setSubmitLink] = useState('');
  const [submitLoading, setSubmitLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [openSnapshot, setOpenSnapshot] = useState<string | null>(null);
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
  }, [id]);

  useEffect(() => { load(); }, [load]);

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

  async function doApprove() {
    setApproveLoading(true);
    try {
      const res = await fetch(`/api/konten/${id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve', alasan: '', approver_user_id: userId }),
      });
      const data = await res.json();
      if (res.ok) {
        const next = STAGES[data.new_status];
        if (stage?.fase === 'ide') toast(next ? `Ide disetujui. Lanjut ke ${stepTitle(next.fase, next.tahap)}.` : 'Ide disetujui sepenuhnya. Konten menjadi To Do.');
        else toast(next ? `Disetujui. Lanjut ke ${stepTitle(next.fase, next.tahap)}.` : 'Disetujui. Konten menjadi Waiting Publish.');
      }
      load();
    } finally {
      setApproveLoading(false);
    }
  }

  async function doReject() {
    if (!rejectAlasan.trim()) { setRejectError('Keterangan wajib diisi'); return; }
    setRejectLoading(true);
    const res = await fetch(`/api/konten/${id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reject', alasan: rejectAlasan.trim(), foto_revisi: rejectFoto.trim() || null, approver_user_id: userId }),
    });
    setRejectLoading(false);
    if (!res.ok) { setRejectError((await res.json()).error ?? 'Gagal submit'); return; }
    toast(stage?.fase === 'ide'
      ? 'Ide konten ditolak. Menunggu penginput memperbaiki dan mengajukan ulang.'
      : 'Konten ditolak. Menunggu PIC mengunggah link revisi.');
    setRejectModal(false);
    setRejectAlasan('');
    setRejectFoto('');
    setRejectError('');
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
  const currentStage = STAGE_BY_ROLE[role];
  const stage = STAGES[status];
  const isPendingApprovalForRole = !!stage && stage.role === role;
  const isCreator = String(konten.created_by) === userId;
  const isOwnerPic = !!konten.pic_name && USER_NAMES[userId] === konten.pic_name;
  const canSubmit = isOwnerPic && canSubmitLink(status);
  const lastRejectApproval = [...konten.approvals].reverse().find(a => a.action === 'reject');

  const lokasiCount = konten.properti?.length ?? 0;

  const pendingOrRejectedIde = PENDING_IDE.includes(status) || REJECTED_IDE.includes(status);
  const hasIde = konten.logs.some(l => l.aksi.startsWith('Ide '));
  const idePassed = konten.approvals.some(a => a.fase === 'ide' && a.tahap === 2 && a.action === 'approve');
  const isIdePhase = pendingOrRejectedIde || (status === 'cancelled' && hasIde && !idePassed);
  const rejectedStage = Object.values(STAGES).find(x => x.rejected === status);

  const decidedSubmissionIds = new Set(konten.approvals.map(a => a.submission_id).filter((x): x is number => x != null));
  const undecided = konten.link_submissions.filter(x => !decidedSubmissionIds.has(x.id)).pop();

  function buildStages(fase: 'ide' | 'hasil'): Stage[] {
    const current = stage?.fase === fase ? stage.tahap : rejectedStage?.fase === fase ? rejectedStage.tahap : 0;
    const passed = fase === 'ide' ? idePassed : status === 'waiting_publish' || status === 'done' || status === 'taken_down';
    return [1, 2].map(tahap => {
      const attempts: Attempt[] = konten!.approvals.filter(a => a.fase === fase && a.tahap === tahap).map(a => ({
        id: `a${a.id}`,
        approved: a.action === 'approve',
        note: a.alasan,
        link: konten!.link_submissions.find(x => x.id === a.submission_id)?.link,
        foto: a.foto_revisi,
        snapshot: a.snapshot,
        at: a.created_at,
        by: a.approver_name,
        byPosition: USERS.find(u => u.id === a.approver_user_id)?.label ?? '-',
      }));
      const approved = attempts.some(a => a.approved);
      let label = 'Menunggu', color = 'bg-slate-100 text-slate-500';
      const ok = 'bg-emerald-100 text-emerald-700';
      if (fase === 'ide' && !approved && (passed || current > tahap)) label = 'Dilewati';
      else if (passed) { label = 'Disetujui'; color = ok; }
      else if (rejectedStage?.fase === fase && current === tahap) { label = 'Ditolak'; color = 'bg-red-100 text-red-700'; }
      else if (stage?.fase === fase && current === tahap) { label = 'Sedang Ditinjau'; color = 'bg-amber-100 text-amber-700'; }
      else if (approved || current > tahap) { label = 'Disetujui'; color = ok; }
      return {
        tahap, role: STAGE_LABELS[tahap], status: label, color, attempts,
        names: USERS.filter(u => u.role === STAGES[tahap === 1 ? 'pending_ide_head_dm' : 'pending_ide_manager'].role).map(u => u.name).join(', '),
      };
    });
  }

  const ideStages = buildStages('ide');
  const hasilStages = buildStages('hasil');
  const totalRevisi = [...ideStages, ...hasilStages].reduce((sum, x) => sum + x.attempts.filter(a => !a.approved).length, 0);

  const timeline: TimelineEvent[] = [
    ...konten.logs.map((l): TimelineEvent => ({
      key: `l${l.id}`,
      created_at: l.created_at,
      color: 'bg-slate-400',
      badgeLabel: 'Aktivitas',
      badgeClass: 'bg-slate-200 text-slate-700',
      title: l.aksi,
      subtitle: `Oleh ${formatUserLabel(l.user_name)}`,
      note: l.catatan,
    })),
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
      badgeLabel: `${a.action === 'approve' ? 'Disetujui' : 'Ditolak'} · ${a.fase === 'ide' ? 'Ide' : 'Hasil'} · ${STAGE_LABELS[a.tahap ?? 0] ?? a.tipe}`,
      badgeClass: a.action === 'approve' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700',
      title: a.action === 'approve' ? 'Approval disetujui' : 'Approval ditolak, perlu revisi',
      subtitle: `Oleh ${formatUserLabel(a.approver_name)}`,
      note: a.alasan || undefined,
      foto: a.foto_revisi,
      snapshot: a.snapshot,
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
          <div className="flex gap-2 shrink-0">
            {canEditKonten(status, role, isCreator) && (
              <button
                onClick={() => router.push(`/konten/${id}/edit`)}
                className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
              >
                {REJECTED_IDE.includes(status) ? 'Ajukan Ulang Ide' : 'Edit'}
              </button>
            )}
            {isIdePhase && canCancelKonten(status, role) && (
              <button
                onClick={() => setCancelOpen(true)}
                className="px-4 py-2 text-sm font-medium rounded-lg bg-white hover:bg-red-50 text-red-600 border border-red-300 transition-colors cursor-pointer"
              >
                Cancel Ide
              </button>
            )}
            {canDeleteKonten(role) && (
              <button
                onClick={async () => {
                  if (!window.confirm('Hapus konten ini? Tindakan tidak bisa dibatalkan.')) return;
                  await fetch(`/api/konten/${id}?user_id=${userId}`, { method: 'DELETE' });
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

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard
          label="Kode"
          value={formatKontenKode(konten)}
          iconBg="bg-red-50" iconColor="text-red-500"
          icon={<svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" /></svg>}
        />
        <SummaryCard
          label="Tanggal Tayang"
          value={formatDateDMY(konten.tanggal_tayang)}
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
              <Detail label="Tanggal Tayang" value={formatDateDMY(konten.tanggal_tayang)} />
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
                {konten.pic_name ? (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">{formatPicLabel(konten.pic_name)}</span>
                ) : <span className="text-slate-400 text-sm">-</span>}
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
                          : <>Link akan tercatat di tabel &quot;Ringkasan Approval Pengerjaan&quot; di bawah.</>}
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

          {(isIdePhase || hasIde) && (
          <Section title="Ringkasan Approval Ide" icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>}>
            <ApprovalSummary stages={ideStages} formatDate={formatDateTime} />
          </Section>
          )}

          {!isIdePhase && (
          <Section title="Ringkasan Approval Pengerjaan" icon={<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>}>
            <ApprovalSummary stages={hasilStages} formatDate={formatDateTime} />
          </Section>
          )}

          {isPendingApprovalForRole && (
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 flex justify-end gap-2">
              <button
                onClick={() => { setRejectModal(true); setRejectAlasan(''); setRejectFoto(''); setRejectError(''); }}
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
                {approveLoading ? 'Menyimpan...' : `Approve ${stage?.fase === 'ide' ? 'Ide' : 'Hasil'} (${currentStage?.label ?? ''})`}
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
              {REJECTED_IDE.includes(status) && isCreator && (
                <button
                  onClick={() => router.push(`/konten/${id}/edit`)}
                  className="mt-3 w-full px-4 py-2 text-sm font-semibold rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white cursor-pointer"
                >
                  ↻ Revisi &amp; Ajukan Ulang Ide
                </button>
              )}
              {isRejectedStatus(status) && lastRejectApproval && (
                <div className="mt-3 text-left bg-red-50 border border-red-200 rounded-lg px-3 py-2.5">
                  <p className="text-xs font-semibold text-red-700">Ditolak pada {statusStepTitle(status)}:</p>
                  <p className="text-xs text-red-600 italic mt-1">&quot;{lastRejectApproval.alasan}&quot;</p>
                  <p className="text-xs text-red-600 mt-2">
                    {REJECTED_IDE.includes(status)
                      ? 'Penginput memperbaiki ide lewat tombol Revisi & Ajukan Ulang Ide, lalu approval mengulang dari tahap pertama.'
                      : 'Silakan perbaiki materi lalu upload link baru untuk mengulang approval dari Tahap 1.'}
                  </p>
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
                <span className="font-medium text-slate-700">{totalRevisi}</span>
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
                        {ev.snapshot && (
                          <div>
                            <SnapshotButton open={openSnapshot === ev.key} onClick={() => setOpenSnapshot(openSnapshot === ev.key ? null : ev.key)} />
                            {openSnapshot === ev.key && <SnapshotPanel snapshot={ev.snapshot} />}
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

      {cancelOpen && (
        <CancelModal kontenId={konten.id} userId={userId} ide onClose={() => setCancelOpen(false)} onDone={load} />
      )}

      {/* Reject Modal */}
      {rejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" onClick={() => setRejectModal(false)} />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h2 className="text-base font-bold text-slate-900 mb-4">Tolak / Minta Revisi</h2>
            {rejectError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{rejectError}</p>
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
