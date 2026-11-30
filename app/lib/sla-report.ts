import { query } from '@/lib/db';
import { DEFAULT_NOTIF_CONFIG, JENIS_NOTIFIKASI, JenisNotifikasi, NotifConfig, reminderDue } from '@/lib/notif-config';
import {
  APPROVAL_TAHAP,
  toWib,
  addMinutes,
  TAHAP_BY_STATUS,
  TAHAP_LABEL,
  TahapKode,
  diffMinutes,
  fmtDurasi,
  fmtJam,
  fmtWib,
  unggahMulai,
  overMinutes,
  projectTayang,
  Projection,
  StatusTayang,
  statusTayangKonten,
} from '@/lib/sla';
import { TahapDb, getPicOptions, getTahapRows } from '@/lib/sla-db';
import { notifikasiPause, pausePerPic, waktuAcuanSla } from '@/lib/pause';
import { getPauseRows, getSegmenPause } from '@/lib/pause-db';
import { notifikasiReschedule } from '@/lib/reschedule';
import { getRescheduleRows } from '@/lib/reschedule-db';

type KontenLoaded = {
  id: number;
  judul: string;
  workflow_status: string;
  jam_tayang: Date | null;
  tanggal_tayang: string;
  tanggal_produksi: string | null;
  jenis_konten_nama: string | null;
  bobot: string | null;
  plotted_at: Date | null;
  current_attempt: number;
  kelebihan_tayang_menit: number | null;
  perlu_plot_ulang: boolean;
  sedang_pause: boolean;
  dijeda_sejak: Date | null;
  pics: string[];
  tahap: TahapDb[];
};

const AKTIF_STATUS = ['to_do', 'on_progress', 'rejected_head_multimedia', 'rejected_head_dm', 'rejected_manager_smbd',
  'pending_head_multimedia', 'pending_head_dm', 'pending_manager_smbd'];

async function loadKonten(): Promise<KontenLoaded[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT k.id, k.judul, k.workflow_status, k.jam_tayang, k.tanggal_tayang::text AS tanggal_tayang,
            k.tanggal_produksi::text AS tanggal_produksi, j.nama AS jenis_konten_nama, b.bobot,
            k.plotted_at, k.current_attempt, k.kelebihan_tayang_menit, k.perlu_plot_ulang, k.sedang_pause,
            (SELECT p.disetujui_at FROM konten_pause p WHERE p.konten_id = k.id AND p.status = 'disetujui'
             ORDER BY p.id DESC LIMIT 1) AS dijeda_sejak,
            COALESCE((SELECT ARRAY_AGG(p.nama ORDER BY p.nama) FROM konten_pic kp JOIN master_pic p ON p.id = kp.pic_id
                      WHERE kp.konten_id = k.id), ARRAY[]::text[]) AS pics
     FROM konten k
     LEFT JOIN master_jenis_konten j ON j.id = k.jenis_konten_id
     LEFT JOIN master_bobot_task b ON b.id = k.bobot_id
     WHERE k.kategori <> 'non_sosmed' -- Non-Sosmed tidak punya SLA: keluar dari Monitoring, notifikasi, dan Timeline
     ORDER BY k.id`
  );
  const out: KontenLoaded[] = [];
  for (const r of rows) {
    out.push({
      id: r.id as number,
      judul: r.judul as string,
      workflow_status: r.workflow_status as string,
      jam_tayang: r.jam_tayang ? new Date(r.jam_tayang as string) : null,
      tanggal_tayang: r.tanggal_tayang as string,
      tanggal_produksi: (r.tanggal_produksi as string | null) ?? null,
      jenis_konten_nama: (r.jenis_konten_nama as string | null) ?? null,
      bobot: (r.bobot as string | null) ?? null,
      plotted_at: r.plotted_at ? new Date(r.plotted_at as string) : null,
      current_attempt: r.current_attempt as number,
      kelebihan_tayang_menit: (r.kelebihan_tayang_menit as number | null) ?? null,
      perlu_plot_ulang: r.perlu_plot_ulang as boolean,
      sedang_pause: !!r.sedang_pause,
      dijeda_sejak: r.sedang_pause && r.dijeda_sejak ? new Date(r.dijeda_sejak as string) : null,
      pics: (r.pics as string[]) ?? [],
      tahap: r.plotted_at ? await getTahapRows(r.id as number) : [],
    });
  }
  return out;
}

function projectionOf(k: KontenLoaded, now: Date): Projection | null {
  if (!k.plotted_at || !k.jam_tayang) return null;
  return projectTayang({ now, jamTayang: k.jam_tayang, status: k.workflow_status, attempt: k.current_attempt, rows: k.tahap });
}

// ---------------------------------------------------------------- monitoring

/** Baris tahap revisi dengan tingkat tertentu (Minor/Major dari Master Durasi Revisi). */
const isRevisi = (tingkat: 'minor' | 'major') => (t: TahapDb) => t.tahap === 'revisi' && (t.tingkat_revisi ?? '').toLowerCase() === tingkat;

/** Status tayang konten: hanya soal jam tayang. Tahap yang over dilaporkan terpisah (tahap_over). */
export type { StatusTayang };

/** Satu tahap yang Over (sudah selesai) milik seorang pelaku, lengkap dengan kontennya untuk popup. */
export type TerlambatItem = {
  konten_id: number; judul: string; jenis_konten_nama: string | null; tanggal_tayang: string;
  tahap: TahapKode; label: string; attempt: number; over_menit: number; berjalan: false;
};

export type TahapOver = { tahap: TahapKode; label: string; attempt: number; over_menit: number; berjalan: boolean; dijeda?: boolean };

export type TahapView = {
  tahap: TahapKode;
  label: string;
  attempt: number;
  tingkat_revisi: string | null;
  rencana_mulai: Date | null;
  rencana_selesai: Date | null;
  mulai: Date | null;
  selesai: Date | null;
  batas: Date | null;
  hasil: string | null;
  over_menit: number | null;
  status: 'selesai' | 'berjalan' | 'belum';
};

export type KontenMonitoring = {
  id: number;
  judul: string;
  tanggal_tayang: string;
  jam_tayang: Date | null;
  jenis_konten_nama: string | null;
  bobot: string | null;
  pics: string[];
  status: string;
  revisi_count: number;
  revisi_minor: number;
  revisi_major: number;
  kelebihan_tayang_menit: number | null;
  estimasi_kelebihan_menit: number | null;
  status_tayang: StatusTayang;
  tahap_over: TahapOver[];
  tahap: TahapView[];
};

export type PersonSummary = {
  nama: string;
  peran: string;
  total_task: number;
  on_progress: number;
  tepat_waktu: number;
  over: number;
  bobot_minor: number;
  bobot_major: number;
  jumlah_revisi: number;
  terlambat: TerlambatItem[];
  revisi_minor: number;
  revisi_major: number;
  jumlah_pause: number;
  menit_pause: number;
};

export type ApproverSummary = {
  nama: string;
  peran: string;
  keputusan: number;
  on_time: number;
  over: number;
  approve: number;
  reject: number;
  lebih_awal: number;
  revisi_minor: number;
  revisi_major: number;
  revisi_lain: number;
  terlambat: TerlambatItem[];
};

export type UploaderSummary = {
  nama: string;
  total: number;
  on_time: number;
  over: number;
  lebih_awal: number;
  terlambat: TerlambatItem[];
};

/** Awal jadwal approval = batas dikurangi durasi (siklus pertama tidak lebih awal dari rencana mulai). */
const awalApproval = (t: TahapDb): Date | null => (t.batas_at ? new Date(t.batas_at.getTime() - t.durasi_menit * 60_000) : null);

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

function tahapViews(k: KontenLoaded, now: Date): TahapView[] {
  return k.tahap.map(t => ({
    tahap: t.tahap,
    label: TAHAP_LABEL[t.tahap],
    attempt: t.attempt,
    tingkat_revisi: t.tingkat_revisi,
    rencana_mulai: t.rencana_mulai,
    rencana_selesai: t.rencana_selesai,
    mulai: t.mulai_at ?? t.tersedia_at,
    selesai: t.selesai_at,
    batas: t.batas_at,
    hasil: t.hasil,
    over_menit: t.over_menit,
    status: t.selesai_at ? 'selesai' : t.tersedia_at && t.tersedia_at <= now ? 'berjalan' : 'belum',
  }));
}

function statusTayangOf(k: KontenLoaded, now: Date, proj: Projection | null): StatusTayang {
  return statusTayangKonten({
    now,
    workflowStatus: k.workflow_status,
    jamTayang: k.jam_tayang,
    kelebihanTayangMenit: k.kelebihan_tayang_menit,
    melewatiJamTayang: !!proj?.melewatiJamTayang,
  });
}

/** Tahap yang melewati batasnya: yang sudah selesai dengan hasil over, atau yang masih berjalan dan sudah lewat batas. */
function tahapOverOf(k: KontenLoaded, now: Date): TahapOver[] {
  const out: TahapOver[] = [];
  for (const t of k.tahap) {
    if (t.selesai_at) {
      if (t.hasil === 'over' && (t.over_menit ?? 0) > 0) out.push({ tahap: t.tahap, label: TAHAP_LABEL[t.tahap], attempt: t.attempt, over_menit: t.over_menit ?? 0, berjalan: false });
    } else if (t.tersedia_at && t.batas_at) {
      const acuan = waktuAcuanSla(t.tahap, now, k.dijeda_sejak);
      if (acuan > t.batas_at) {
        out.push({ tahap: t.tahap, label: TAHAP_LABEL[t.tahap], attempt: t.attempt, over_menit: Math.ceil(diffMinutes(acuan, t.batas_at)), berjalan: true, dijeda: acuan !== now });
      }
    }
  }
  return out;
}

export type PeriodeFilter = { bulan?: number; tahun?: number };

/** Filter bulan dan tahun (berdasarkan tanggal tayang, WIB); keduanya opsional, kosong = semua. */
/** Konten pada periode yang sudah diplot (punya jadwal SLA), tanpa Cancelled. Yang belum diplot belum punya apa-apa untuk diukur. */
async function muatKontenPeriode(periode: PeriodeFilter) {
  return (await loadKonten()).filter(
    k =>
      k.plotted_at &&
      k.workflow_status !== 'cancelled' &&
      (!periode.tahun || Number(k.tanggal_tayang.slice(0, 4)) === periode.tahun) &&
      (!periode.bulan || Number(k.tanggal_tayang.slice(5, 7)) === periode.bulan)
  );
}

export async function buildMonitoring(now: Date, periode: PeriodeFilter = {}) {
  const all = await muatKontenPeriode(periode);

  const kontenOfTahap = new Map(all.flatMap(k => k.tahap.map(t => [t.id, k] as const)));
  const itemOf = (t: TahapDb): TerlambatItem => {
    const k = kontenOfTahap.get(t.id)!;
    return {
      konten_id: k.id, judul: k.judul, jenis_konten_nama: k.jenis_konten_nama, tanggal_tayang: k.tanggal_tayang,
      tahap: t.tahap, label: TAHAP_LABEL[t.tahap], attempt: t.attempt, over_menit: t.over_menit ?? 0, berjalan: false,
    };
  };

  const users = await query<{ id: number; name: string; role: string }>(`SELECT id, name, role FROM users ORDER BY id`);
  const userById = new Map(users.map(u => [u.id, u]));
  const segmenPause = await getSegmenPause();
  const kontenIdsPeriode = new Set(all.map(k => k.id));

  const kontenRows: KontenMonitoring[] = all.map(k => {
    const proj = projectionOf(k, now);
    return {
      id: k.id,
      judul: k.judul,
      tanggal_tayang: k.tanggal_tayang,
      jam_tayang: k.jam_tayang,
      jenis_konten_nama: k.jenis_konten_nama,
      bobot: k.bobot,
      pics: k.pics,
      status: k.workflow_status,
      revisi_count: k.tahap.filter(t => t.tahap === 'revisi').length,
      revisi_minor: k.tahap.filter(isRevisi('minor')).length,
      revisi_major: k.tahap.filter(isRevisi('major')).length,
      kelebihan_tayang_menit: k.kelebihan_tayang_menit,
      estimasi_kelebihan_menit: proj ? proj.kelebihanMenit : null,
      status_tayang: statusTayangOf(k, now, proj),
      tahap_over: tahapOverOf(k, now),
      tahap: tahapViews(k, now),
    };
  });

  // per PIC (staff multimedia)
  const picNames = [...new Set(all.flatMap(k => k.pics))].sort();
  const perPic: PersonSummary[] = picNames.map(nama => {
    const mine = all.filter(k => k.pics.includes(nama));
    const prodRows = mine.flatMap(k => k.tahap.filter(t => t.tahap === 'produksi' && t.selesai_at));
    const revisiRows = mine.flatMap(k => k.tahap.filter(t => t.tahap === 'revisi' && t.selesai_at));
    const picUser = users.find(u => u.name === nama);
    const pause = picUser ? pausePerPic(segmenPause, picUser.id, kontenIdsPeriode, now) : { jumlah: 0, menit: 0 };
    return {
      nama,
      peran: 'Staff Multimedia',
      total_task: mine.length,
      on_progress: mine.filter(k => AKTIF_STATUS.includes(k.workflow_status)).length,
      tepat_waktu: [...prodRows, ...revisiRows].filter(t => t.hasil === 'on_time').length,
      over: [...prodRows, ...revisiRows].filter(t => t.hasil === 'over').length,
      bobot_minor: mine.filter(k => (k.bobot ?? '').toLowerCase() === 'minor').length,
      bobot_major: mine.filter(k => (k.bobot ?? '').toLowerCase() === 'major').length,
      jumlah_revisi: mine.reduce((n, k) => n + k.tahap.filter(t => t.tahap === 'revisi').length, 0),
      terlambat: [...prodRows, ...revisiRows].filter(t => t.hasil === 'over').map(itemOf),
      revisi_minor: mine.reduce((n, k) => n + k.tahap.filter(isRevisi('minor')).length, 0),
      revisi_major: mine.reduce((n, k) => n + k.tahap.filter(isRevisi('major')).length, 0),
      jumlah_pause: pause.jumlah,
      menit_pause: pause.menit,
    };
  });

  // per approver
  const approvalRows = all.flatMap(k => k.tahap.filter(t => (APPROVAL_TAHAP as string[]).includes(t.tahap) && t.selesai_at).map(t => ({ k, t })));
  const approverIds = [...new Set(approvalRows.map(x => x.t.actor_user_id).filter((v): v is number => v !== null))];
  const perApprover: ApproverSummary[] = approverIds.map(uid => {
    const mine = approvalRows.filter(x => x.t.actor_user_id === uid);
    const rejects = mine.filter(x => x.t.keputusan === 'reject');
    const tingkatOf = (x: { k: KontenLoaded; t: TahapDb }) =>
      x.k.tahap.find(r => r.tahap === 'revisi' && r.attempt === x.t.attempt)?.tingkat_revisi ?? null;
    const user = userById.get(uid);
    return {
      nama: user?.name ?? `User ${uid}`,
      peran: TAHAP_LABEL[mine[0].t.tahap],
      keputusan: mine.length,
      on_time: mine.filter(x => x.t.hasil === 'on_time').length,
      over: mine.filter(x => x.t.hasil === 'over').length,
      terlambat: mine.filter(x => x.t.hasil === 'over').map(x => itemOf(x.t)),
      approve: mine.filter(x => x.t.keputusan === 'approve').length,
      reject: rejects.length,
      lebih_awal: mine.filter(x => { const a = awalApproval(x.t); return a !== null && x.t.selesai_at! < a; }).length,
      revisi_minor: rejects.filter(x => (tingkatOf(x) ?? '').toLowerCase() === 'minor').length,
      revisi_major: rejects.filter(x => (tingkatOf(x) ?? '').toLowerCase() === 'major').length,
      revisi_lain: rejects.filter(x => !['minor', 'major'].includes((tingkatOf(x) ?? '').toLowerCase())).length,
    };
  });

  // per Staff Sosmed (upload)
  const uploadRows = all.flatMap(k => k.tahap.filter(t => t.tahap === 'unggah' && t.selesai_at));
  const uploaderIds = [...new Set(uploadRows.map(t => t.actor_user_id).filter((v): v is number => v !== null))];
  const perUploader: UploaderSummary[] = uploaderIds.map(uid => {
    const mine = uploadRows.filter(t => t.actor_user_id === uid);
    // upload sebelum jadwal upload dibuka dicatat sebagai "lebih awal"
    const awalOf = (t: TahapDb) => (t.tersedia_at ? unggahMulai(t.tersedia_at, t.rencana_mulai) : null);
    const lebihAwal = mine.filter(t => { const a = awalOf(t); return a !== null && t.selesai_at! < a; });
    return {
      nama: userById.get(uid)?.name ?? `User ${uid}`,
      total: mine.length,
      on_time: mine.filter(t => t.hasil === 'on_time').length,
      over: mine.filter(t => t.hasil === 'over').length,
      terlambat: mine.filter(t => t.hasil === 'over').map(itemOf),
      lebih_awal: lebihAwal.length,
    };
  });

  return { now: now.toISOString(), bulan: periode.bulan ?? null, tahun: periode.tahun ?? null, konten: kontenRows, per_pic: perPic, per_approver: perApprover, per_uploader: perUploader };
}

// ---------------------------------------------------------------- rincian per orang

export type DetailJenis = 'produksi' | 'approval' | 'publish';
export const DETAIL_JENIS: DetailJenis[] = ['produksi', 'approval', 'publish'];

/** Satu baris rincian: satu pekerjaan (produksi/revisi), satu keputusan approval, atau satu upload. */
export type DetailRow = {
  konten_id: number; judul: string; jenis_konten_nama: string | null; tanggal_tayang: string; bobot: string | null;
  tahap: TahapKode; label: string; attempt: number; tingkat: string | null;
  jatah_menit: number;
  rencana_mulai: Date | null; rencana_selesai: Date | null;
  diterima: Date | null; mulai: Date | null; selesai: Date | null; batas: Date | null;
  durasi_aktual_menit: number | null;
  keputusan: string | null;
  hasil: 'on_time' | 'over' | 'melewati' | 'berjalan' | 'belum';
  over_menit: number;
  lebih_awal: boolean;
};

const ROLE_TAHAP: Record<string, TahapKode> = { head_multimedia: 'head_multimedia', head_dm: 'head_dm', manager_smbd: 'manager_smbd' };

/**
 * Rincian di balik angka pada tab Produksi, Approval, dan Publish (per orang, ikut filter periode).
 * Produksi: tiap produksi dan revisi milik PIC. Approval: tiap keputusan (dan yang sedang menunggu) milik approver.
 * Publish: tiap upload milik Staff Sosmed. Jumlah baris selesai sama dengan angka On-time + Over di tabnya.
 */
export async function buildMonitoringDetail(now: Date, jenis: DetailJenis, nama: string, periode: PeriodeFilter = {}) {
  const all = await muatKontenPeriode(periode);
  const users = await query<{ id: number; name: string; role: string }>(`SELECT id, name, role FROM users ORDER BY id`);
  const user = users.find(u => u.name === nama);

  const rowOf = (k: KontenLoaded, t: TahapDb): DetailRow => {
    const selesai = t.selesai_at;
    const mulai = t.mulai_at ?? t.tersedia_at;
    let hasil: DetailRow['hasil'];
    if (selesai) hasil = t.hasil === 'over' ? 'over' : 'on_time';
    else if (t.tersedia_at && t.batas_at && waktuAcuanSla(t.tahap, now, k.dijeda_sejak) > t.batas_at) hasil = 'melewati';
    else hasil = t.tersedia_at ? 'berjalan' : 'belum';
    const awalUnggah = t.tahap === 'unggah' && t.tersedia_at ? unggahMulai(t.tersedia_at, t.rencana_mulai) : null;
    const awalAppr = APPROVAL_TAHAP.includes(t.tahap) ? awalApproval(t) : null;
    const awalJadwal = awalUnggah ?? awalAppr;
    return {
      konten_id: k.id, judul: k.judul, jenis_konten_nama: k.jenis_konten_nama, tanggal_tayang: k.tanggal_tayang, bobot: k.bobot,
      tahap: t.tahap, label: TAHAP_LABEL[t.tahap], attempt: t.attempt,
      tingkat: t.tahap === 'revisi' ? t.tingkat_revisi
        : t.keputusan === 'reject' ? (k.tahap.find(r => r.tahap === 'revisi' && r.attempt === t.attempt)?.tingkat_revisi ?? null) : null,
      jatah_menit: t.durasi_menit,
      rencana_mulai: t.rencana_mulai, rencana_selesai: t.rencana_selesai,
      diterima: t.tersedia_at, mulai, selesai, batas: t.batas_at,
      durasi_aktual_menit: selesai && mulai ? diffMinutes(selesai, awalUnggah && selesai >= awalUnggah ? awalUnggah : mulai) : null,
      keputusan: t.keputusan, hasil, over_menit: t.over_menit ?? 0,
      lebih_awal: !!(awalJadwal && selesai && selesai < awalJadwal),
    };
  };

  const rows: DetailRow[] = [];
  if (jenis === 'produksi') {
    for (const k of all.filter(x => x.pics.includes(nama))) {
      for (const t of k.tahap) if (t.tahap === 'produksi' || t.tahap === 'revisi') rows.push(rowOf(k, t));
    }
  } else if (jenis === 'approval' && user && ROLE_TAHAP[user.role]) {
    for (const k of all) {
      for (const t of k.tahap) {
        if (t.tahap !== ROLE_TAHAP[user.role]) continue;
        if (t.actor_user_id === user.id || (!t.selesai_at && t.tersedia_at)) rows.push(rowOf(k, t));
      }
    }
  } else if (jenis === 'publish' && user) {
    for (const k of all) {
      for (const t of k.tahap) if (t.tahap === 'unggah' && t.selesai_at && t.actor_user_id === user.id) rows.push(rowOf(k, t));
    }
  }
  rows.sort((a, b) => a.tanggal_tayang.localeCompare(b.tanggal_tayang) || a.konten_id - b.konten_id || (a.diterima?.getTime() ?? 0) - (b.diterima?.getTime() ?? 0));

  const selesai = rows.filter(r => r.selesai);
  const pause = jenis === 'produksi' && user
    ? pausePerPic(await getSegmenPause(), user.id, new Set(all.map(k => k.id)), now)
    : { jumlah: 0, menit: 0 };
  return {
    jenis, nama, now: now.toISOString(), bulan: periode.bulan ?? null, tahun: periode.tahun ?? null,
    ringkasan: {
      selesai: selesai.length,
      tepat_waktu: selesai.filter(r => r.hasil === 'on_time').length,
      terlambat: selesai.filter(r => r.hasil === 'over').length,
      ditolak: selesai.filter(r => r.keputusan === 'reject').length,
      lebih_awal: selesai.filter(r => r.lebih_awal).length,
      menunggu: rows.length - selesai.length,
      jumlah_pause: pause.jumlah,
      menit_pause: pause.menit,
    },
    rows,
  };
}


// ---------------------------------------------------------------- notifikasi

export type Notif = {
  id: string;
  level: 'info' | 'warning' | 'danger';
  title: string;
  detail: string;
  konten_id: number;
};

const ORDER = { danger: 0, warning: 1, info: 2 } as const;

/** Baca Master Waktu Notifikasi; bila tabel belum dimigrasi, pakai nilai bawaan PRD. */
export async function loadNotifConfig(): Promise<NotifConfig> {
  const cfg: NotifConfig = { ...DEFAULT_NOTIF_CONFIG };
  try {
    const rows = await query<{ jenis: string; menit_sebelum: number; aktif: boolean }>(`SELECT jenis, menit_sebelum, aktif FROM master_waktu_notifikasi`);
    for (const r of rows) {
      if ((JENIS_NOTIFIKASI as string[]).includes(r.jenis)) cfg[r.jenis as JenisNotifikasi] = { menit: r.menit_sebelum, aktif: r.aktif };
    }
  } catch (err) {
    if (!/master_waktu_notifikasi.*does not exist/i.test(err instanceof Error ? err.message : String(err))) throw err;
  }
  return cfg;
}

export async function buildNotifications(userId: number, now: Date, config?: NotifConfig): Promise<Notif[]> {
  const notifConfig = config ?? (await loadNotifConfig());
  const users = await query<{ id: number; name: string; role: string }>(`SELECT id, name, role FROM users WHERE id = $1`, [userId]);
  if (!users.length) return [];
  const { name, role } = users[0];
  const all = await loadKonten();
  const out: Notif[] = [];
  const push = (n: Notif) => out.push(n);

  for (const k of all) {
    const attempt = k.current_attempt;
    const aktif = [...k.tahap].reverse().find(t => t.tersedia_at && !t.selesai_at);
    const proj = projectionOf(k, now);
    const rem = aktif?.batas_at ? diffMinutes(aktif.batas_at, now) : null;
    const status = k.workflow_status;

    if (role === 'tim_multimedia' && k.pics.includes(name)) {
      if (status === 'to_do' && aktif) {
        push({ id: `${k.id}-tugas`, level: 'info', konten_id: k.id, title: `Tugas baru: ${k.judul}`,
          detail: `Batas produksi ${fmtJam(aktif.batas_at)}. Tekan Mulai saat mengerjakan.` });
      }
      if ((status === 'to_do' || status === 'on_progress') && aktif?.tahap === 'produksi' && rem !== null && !k.sedang_pause) {
        if (rem <= 0) push({ id: `${k.id}-prod-late`, level: 'danger', konten_id: k.id, title: `Over ${fmtDurasi(-rem)}: ${k.judul}`, detail: `Batas produksi ${fmtJam(aktif.batas_at)} sudah lewat.` });
        else if (reminderDue(notifConfig, 'produksi', rem)) push({ id: `${k.id}-prod-rem`, level: 'warning', konten_id: k.id, title: `Pengingat: ${fmtDurasi(rem)} lagi: ${k.judul}`, detail: `Batas produksi ${fmtJam(aktif.batas_at)}.` });
      }
      if (status.startsWith('rejected_') && aktif?.tahap === 'revisi' && rem !== null && !k.sedang_pause) {
        push({ id: `${k.id}-revisi`, level: rem <= 0 ? 'danger' : 'warning', konten_id: k.id,
          title: rem <= 0 ? `Revisi Over ${fmtDurasi(-rem)}: ${k.judul}` : `Revisi masuk (${aktif.tingkat_revisi ?? '-'}): ${k.judul}`,
          detail: `Batas revisi ${fmtJam(aktif.batas_at)} (${fmtDurasi(aktif.durasi_menit)}).` });
      }
      if (status === 'waiting_publish') {
        push({ id: `${k.id}-approved`, level: 'info', konten_id: k.id, title: `Disetujui semua tahap: ${k.judul}`, detail: 'Menunggu Staff Sosmed mengunggah link publikasi.' });
      }
    }

    const stage = APPROVAL_TAHAP.find(t => TAHAP_BY_STATUS[status] === t);
    const myStage: TahapKode | null = role === 'head_multimedia' ? 'head_multimedia' : role === 'head_dm' ? 'head_dm' : role === 'manager_smbd' ? 'manager_smbd' : null;
    if (myStage) {
      if (stage === myStage && aktif && rem !== null) {
        push({ id: `${k.id}-masuk`, level: attempt > 1 ? 'warning' : 'info', konten_id: k.id,
          title: attempt > 1 ? `Konten revisi masuk: ${k.judul}` : `Konten masuk untuk approval: ${k.judul}`,
          detail: `Batas approval ${fmtJam(aktif.batas_at)}.` });
        if (rem <= 0) push({ id: `${k.id}-appr-late`, level: 'danger', konten_id: k.id, title: `Approval Over ${fmtDurasi(-rem)}: ${k.judul}`, detail: `Batas ${fmtJam(aktif.batas_at)} sudah lewat.` });
        else if (reminderDue(notifConfig, 'approval', rem)) push({ id: `${k.id}-appr-rem`, level: 'warning', konten_id: k.id, title: `Pengingat: ${fmtDurasi(rem)} lagi: ${k.judul}`, detail: `Batas approval ${fmtJam(aktif.batas_at)}.` });
      }
      if (proj?.melewatiJamTayang) {
        push({ id: `${k.id}-estimasi`, level: 'warning', konten_id: k.id, title: `Estimasi tayang melewati jam tayang: ${k.judul}`,
          detail: `Diperkirakan lewat ${fmtDurasi(proj.kelebihanMenit)} dari jam tayang ${fmtJam(k.jam_tayang)}.` });
      }
      if (myStage === 'head_multimedia') {
        if (status === 'menunggu_plotting') {
          push({ id: `${k.id}-plot`, level: k.perlu_plot_ulang ? 'warning' : 'info', konten_id: k.id,
            title: k.perlu_plot_ulang ? `Perlu plot ulang: ${k.judul}` : `Konten siap diplot: ${k.judul}`,
            detail: `Jam tayang ${fmtJam(k.jam_tayang)} (${k.tanggal_tayang}).` });
        }
        const dmOk = k.tahap.some(t => t.tahap === 'head_dm' && t.attempt === attempt && t.keputusan === 'approve');
        if (dmOk && (status === 'pending_manager_smbd' || status === 'waiting_publish')) {
          push({ id: `${k.id}-naik`, level: 'info', konten_id: k.id, title: `Disetujui tingkat atasnya: ${k.judul}`, detail: 'Head Digital Marketing sudah menyetujui.' });
        }
      }
      if (myStage === 'head_dm') {
        if (status === 'belum_ada_jam_tayang') {
          push({ id: `${k.id}-jam`, level: 'info', konten_id: k.id, title: `Konten baru menunggu jam tayang: ${k.judul}`, detail: `Rencana tanggal tayang ${k.tanggal_tayang}.` });
        }
        if (status === 'waiting_publish') {
          push({ id: `${k.id}-naik`, level: 'info', konten_id: k.id, title: `Disetujui tingkat atasnya: ${k.judul}`, detail: 'Manager BDSM sudah menyetujui.' });
        }
      }
    }

    if (role === 'tim_sosmed' && status === 'waiting_publish' && aktif?.tahap === 'unggah' && rem !== null) {
      const jendela = aktif.tersedia_at ? unggahMulai(aktif.tersedia_at, aktif.rencana_mulai) : null;
      if (jendela && now < jendela) {
        // jadwal upload belum dibuka: countdown belum berjalan (boleh diunggah lebih awal, tetap on-time)
        push({ id: `${k.id}-publish`, level: 'info', konten_id: k.id, title: `Konten siap publish: ${k.judul}`,
          detail: `Jadwal upload dibuka ${fmtWib(jendela)} (${fmtDurasi(aktif.durasi_menit)} sebelum jam tayang ${fmtWib(k.jam_tayang)}).` });
      } else {
        push({ id: `${k.id}-publish`, level: rem <= 0 ? 'danger' : 'info', konten_id: k.id,
          title: rem <= 0 ? `Upload Over ${fmtDurasi(-rem)}: ${k.judul}` : `Jadwal upload dibuka: ${k.judul}`,
          detail: `Jam tayang ${fmtJam(k.jam_tayang)}; upload paling lambat ${fmtJam(aktif.batas_at)}.` });
        if (reminderDue(notifConfig, 'unggah', rem)) {
          push({ id: `${k.id}-publish-rem`, level: 'warning', konten_id: k.id, title: `Pengingat: ${fmtDurasi(rem)} lagi: ${k.judul}`, detail: 'Segera unggah link publikasi.' });
        }
      }
    }
  }

  // Pause: permintaan masuk untuk approver, hasil untuk PIC, dan peringatan belum Resume pukul 16:00
  const pauseRows = await getPauseRows(`p.status IN ('pending_head_multimedia', 'pending_manager_smbd', 'disetujui', 'ditolak')`).catch(err => {
    if (/konten_pause.*does not exist/i.test(err instanceof Error ? err.message : String(err))) return [];
    throw err;
  });
  out.push(...notifikasiPause({
    userId, role, now,
    pauses: pauseRows.map(p => ({
      id: p.id, konten_id: p.konten_id, judul: all.find(k => k.id === p.konten_id)?.judul ?? '', status: p.status, alasan: p.alasan,
      picUserId: p.pic_user_id, picNama: p.pic_nama, diajukanAt: p.diajukan_at, disetujuiAt: p.disetujui_at,
      keputusan: p.keputusan.map(x => ({ role: x.role, keputusan: x.keputusan, alasan: x.alasan, approverNama: x.approver_nama, diputuskanAt: x.diputuskan_at })),
    })),
  }));

  // Reschedule: Head lain dan Manager BDSM saat pending, hasil untuk pengaju
  const reschedRows = await getRescheduleRows(`r.status IN ('menunggu', 'disetujui', 'ditolak')`).catch(err => {
    if (/konten_reschedule.*does not exist/i.test(err instanceof Error ? err.message : String(err))) return [];
    throw err;
  });
  const judulOf = (id: number) => all.find(k => k.id === id)?.judul ?? '';
  out.push(...notifikasiReschedule({
    userId, role, now,
    items: reschedRows.map(r => ({
      id: r.id, kontenAId: r.konten_a_id, kontenBId: r.konten_b_id, judulA: judulOf(r.konten_a_id), judulB: judulOf(r.konten_b_id),
      status: r.status, alasan: r.alasan, requesterUserId: r.requester_user_id, requesterRole: r.requester_role,
      requesterNama: r.requester_nama, diputuskanAt: r.diputuskan_at, approverNama: r.approver_nama, alasanKeputusan: r.alasan_keputusan,
    })),
  }));

  // jangan duplikat id
  const seen = new Set<string>();
  return out
    .filter(n => (seen.has(n.id) ? false : (seen.add(n.id), true)))
    .sort((a, b) => ORDER[a.level] - ORDER[b.level]);
}

export { overMinutes };

// ---------------------------------------------------------------- timeline harian

export type TimelineBlock = {
  konten_id: number;
  judul: string;
  tahap: TahapKode;
  attempt: number;
  mulai: Date;
  selesai: Date;
  state: 'rencana' | 'berjalan' | 'selesai';
  bentrok: boolean;
  over_menit: number; // 0 = tidak over; tahap yang melewati batasnya (selesai atau masih berjalan)
  akhir_aktual: Date | null; // untuk tahap over: waktu selesai aktual, atau sekarang bila masih berjalan (ekor di timeline)
};

export type TimelineLane = { key: string; label: string; kind: 'pic' | 'approver' | 'sosmed'; blocks: TimelineBlock[] };

/** Blok produksi per PIC dan blok approval per tahap pada satu hari (WIB); blok yang saling tumpang tindih ditandai bentrok. */
export async function buildTimeline(dateStr: string, now: Date) {
  const hariMulai = toWib(dateStr, '00:00');
  const hariSelesai = addMinutes(hariMulai, 24 * 60);
  const all = (await loadKonten()).filter(k => k.plotted_at && k.workflow_status !== 'cancelled');

  const lanes = new Map<string, TimelineLane>();
  const lane = (key: string, label: string, kind: TimelineLane['kind']) => {
    if (!lanes.has(key)) lanes.set(key, { key, label, kind, blocks: [] });
    return lanes.get(key)!;
  };

  // semua staff yang terlibat punya lane, juga bila tidak punya jadwal pada hari yang dilihat
  for (const p of await getPicOptions()) lane(`pic:${p.nama}`, p.nama, 'pic');
  for (const t of APPROVAL_TAHAP) lane(`tahap:${t}`, TAHAP_LABEL[t], 'approver');
  const sosmed = await query<{ name: string }>(`SELECT name FROM users WHERE role = 'tim_sosmed' ORDER BY id`);
  lane('tahap:unggah', sosmed.length === 1 ? sosmed[0].name : 'Staff Sosmed', 'sosmed');

  for (const k of all) {
    for (const t of k.tahap) {
      const rencana = t.attempt === 1 && t.tahap !== 'revisi';
      const mulai = rencana ? t.rencana_mulai : t.tersedia_at;
      const selesai = rencana ? t.rencana_selesai : t.batas_at;
      if (!mulai || !selesai || selesai <= hariMulai || mulai >= hariSelesai) continue;
      const acuan = waktuAcuanSla(t.tahap, now, k.dijeda_sejak);
      const block: TimelineBlock = {
        konten_id: k.id, judul: k.judul, tahap: t.tahap, attempt: t.attempt, mulai, selesai,
        state: t.selesai_at ? 'selesai' : t.tersedia_at && t.tersedia_at <= now ? 'berjalan' : 'rencana',
        bentrok: false,
        over_menit: t.selesai_at
          ? (t.hasil === 'over' ? t.over_menit ?? 0 : 0)
          : t.tersedia_at && t.batas_at && acuan > t.batas_at ? Math.ceil(diffMinutes(acuan, t.batas_at)) : 0,
        akhir_aktual: null,
      };
      if (block.over_menit > 0) block.akhir_aktual = t.selesai_at ?? acuan;
      if (t.tahap === 'produksi' || t.tahap === 'revisi') {
        for (const pic of k.pics) lane(`pic:${pic}`, pic, 'pic').blocks.push({ ...block });
      } else if (t.tahap === 'unggah') {
        lane('tahap:unggah', 'Staff Sosmed', 'sosmed').blocks.push(block);
      } else {
        lane(`tahap:${t.tahap}`, TAHAP_LABEL[t.tahap], 'approver').blocks.push(block);
      }
    }
  }

  for (const l of lanes.values()) {
    l.blocks.sort((a, b) => a.mulai.getTime() - b.mulai.getTime());
    if (l.kind === 'sosmed') continue; // beberapa konten boleh diunggah bersamaan, bukan bentrok
    for (let i = 0; i < l.blocks.length; i++) {
      for (let j = i + 1; j < l.blocks.length; j++) {
        if (l.blocks[j].mulai < l.blocks[i].selesai && l.blocks[i].konten_id !== l.blocks[j].konten_id) {
          l.blocks[i].bentrok = true;
          l.blocks[j].bentrok = true;
        }
      }
    }
  }

  const order = (l: TimelineLane) =>
    l.kind === 'pic' ? 0 : l.kind === 'approver' ? 1 + APPROVAL_TAHAP.indexOf(l.key.slice(6) as TahapKode) / 10 : 2;
  const list = [...lanes.values()].sort((a, b) => order(a) - order(b) || a.label.localeCompare(b.label));
  const pics = (await query<{ nama: string }>('SELECT nama FROM master_pic ORDER BY nama')).map(r => r.nama);
  return { date: dateStr, now: now.toISOString(), lanes: list, pics };
}
