// Seed demo: skenario konten untuk semua situasi, dihitung dari waktu simulasi "sekarang" saat reset.
// Modul murni (tanpa DB). Reset (/api/init) memakai buildDemoSeedSql(); data selalu valid kapan pun di-reset
// karena semua tanggal berupa selisih hari dari tanggal WIB saat reset, dan jam simulasi diset ke 12:00 WIB hari itu.
// Skenario diuji di demo-seed.test.ts terhadap aturan Jam Tayang, Plotting, Pause dan Reschedule.

import {
  APPROVAL_TAHAP,
  Durasi,
  PlanTahap,
  TahapKode,
  addMinutes,
  approvalBatas,
  computePlan,
  statusSla,
  toWib,
  unggahBatas,
  wibDateStr,
} from './sla';
import { sisaProduksiSaatDisetujui } from './pause';

export type Jenis = 'Video Reel' | 'Desain Grafis';
export type Bobot = 'major' | 'minor';
export type Tingkat = 'Minor' | 'Major';

/** Nilai awal master (sama dengan seed.sql; dicek di demo-seed.test.ts). */
export const BOBOT_MENIT: Record<Jenis, Record<Bobot, number>> = {
  'Video Reel': { major: 180, minor: 120 },
  'Desain Grafis': { major: 120, minor: 60 },
};
export const REVISI_MENIT: Record<Jenis, Record<Tingkat, number>> = {
  'Video Reel': { Minor: 30, Major: 60 },
  'Desain Grafis': { Minor: 30, Major: 60 },
};
export const WAKTU_TAHAPAN = { head_multimedia: 15, head_dm: 15, manager_smbd: 15, unggah: 15 };

export const DEMO_USERS = {
  headMultimedia: 'Ridlo S. Nugroho',
  headDm: 'Saskia Ekky',
  manager: 'Fadli Hartanto',
  staffSosmed: 'Rahmat',
} as const;

const ROLE_USER: Record<string, string> = {
  head_multimedia: DEMO_USERS.headMultimedia,
  head_dm: DEMO_USERS.headDm,
  manager_smbd: DEMO_USERS.manager,
};

/** Jam simulasi demo: 12:00 WIB pada tanggal WIB saat reset (jam berjalan dari titik itu). */
export function demoSimNow(realNow: Date): Date {
  return toWib(wibDateStr(realNow), '12:00');
}

// ---------- model keluaran ----------

export type DemoTahap = {
  attempt: number;
  tahap: TahapKode;
  durasi: number;
  tingkatRevisi: Tingkat | null;
  rencanaMulai: Date | null;
  rencanaSelesai: Date | null;
  tersediaAt: Date | null;
  mulaiAt: Date | null;
  selesaiAt: Date | null;
  batasAt: Date | null;
  hasil: 'on_time' | 'over' | null;
  overMenit: number | null;
  keputusan: 'approve' | 'reject' | null;
  actor: string | null;
};

export type DemoSubmission = { id: number; at: Date; link: string; by: string };
export type DemoApproval = { submissionId: number | null; at: Date; tahap: 1 | 2 | 3; role: string; action: 'approve' | 'reject'; by: string; alasan: string | null };

export type DemoPause = {
  id: number;
  attempt: number;
  tahap: 'produksi';
  pic: string;
  alasan: string;
  status: 'pending_head_multimedia' | 'pending_manager_smbd' | 'disetujui' | 'dilanjutkan';
  diajukanAt: Date;
  sisaMenit: number | null;
  disetujuiAt: Date | null;
  dilanjutkanAt: Date | null;
  keputusan: { role: string; by: string; at: Date; keputusan: 'approve' }[];
  segmen: { pic: string; mulaiAt: Date; selesaiAt: Date | null }[];
};

export type DemoKonten = {
  id: number;
  key: string;
  judul: string;
  materi: string;
  catatan: string | null;
  kategori: 'sosmed' | 'non_sosmed';
  jenis: Jenis;
  tipe: string;
  akun: 'DP' | 'DJ';
  platforms: string[];
  insights: string[];
  tipeLokasi: 'lokasi' | 'kota';
  lokasiKota: string | null;
  properti: string[];
  workflowStatus: string;
  tanggalTayang: string | null; // Sosmed: tanggal Jam Tayang / tanggal rencana; Non-Sosmed: Tanggal Target
  jamTayang: Date | null;
  tanggalProduksi: string | null;
  jamManager: Date | null;
  bobot: Bobot | null;
  pic: string | null;
  plottedAt: Date | null;
  plottingWarnings: string[];
  mulaiAt: Date | null;
  currentAttempt: number;
  kelebihanTayangMenit: number | null;
  sedangPause: boolean;
  linkKonten: string | null;
  createdAt: Date;
  plan: PlanTahap[]; // rencana hasil Plotting (kosong bila belum diplot / Non-Sosmed)
  tahap: DemoTahap[];
  submissions: DemoSubmission[];
  approvals: DemoApproval[];
  uploads: { at: Date; by: string; bukti: string }[];
  platformLinks: Record<string, string>;
  pause: DemoPause | null;
};

export type DemoReschedule = {
  id: number;
  kontenAId: number;
  kontenBId: number;
  requester: string;
  requesterRole: 'head_multimedia' | 'head_dm';
  alasan: string;
  jamALama: Date;
  jamBLama: Date;
  diajukanAt: Date;
};

export type DemoSeed = {
  simNow: Date;
  offsetSeconds: number;
  kontens: DemoKonten[];
  reschedules: DemoReschedule[];
};

// ---------- spesifikasi skenario ----------

type At = [day: number, hhmm: string]; // selisih hari dari hari reset, jam WIB

type Keputusan = { tahap: 'head_multimedia' | 'head_dm' | 'manager_smbd'; at: At; action: 'approve' | 'reject'; tingkat?: Tingkat; alasan?: string };

type Spec = {
  key: string;
  judul: string;
  materi: string;
  jenis: Jenis;
  tipe: string;
  akun: 'DP' | 'DJ';
  properti: string[];
  kota?: string;
  kategori?: 'non_sosmed';
  tayang?: At; // Jam Tayang (Sosmed)
  tanggalDay?: number; // Sosmed tanpa Jam Tayang: tanggal rencana; Non-Sosmed: Tanggal Target
  plot?: { pic: string; bobot: Bobot; prodDay: number; jamManager: string; plottedAt: At };
  nonSosmed?: { pic: string; prodDay: number };
  mulai?: At;
  submit?: At[];
  keputusan?: Keputusan[];
  upload?: At;
  pause?: { diajukan: At; alasan: string; hm?: At; mgr?: At; resume?: At };
};

const ANGGRI = 'Anggri Nugroho';
const GALIH = 'Galih Rian';
const ARIF = 'Arif Hendrawan';
const IKHLASH = 'Ikhlash Agus Saputro';

export const SPECS: Spec[] = [
  // --- riwayat selesai ---
  {
    key: 'done-ontime', judul: 'Tips Memilih Rumah Pertama', materi: 'Carousel 5 tips memilih rumah pertama', jenis: 'Desain Grafis', tipe: 'Carousel Informatif', akun: 'DP',
    properti: ['D\'PARAGON PAMELA 1'], tayang: [-1, '14:00'],
    plot: { pic: ARIF, bobot: 'minor', prodDay: -2, jamManager: '11:00', plottedAt: [-3, '15:00'] },
    mulai: [-2, '09:30'], submit: [[-2, '10:25']],
    keputusan: [
      { tahap: 'head_multimedia', at: [-2, '10:35'], action: 'approve' },
      { tahap: 'head_dm', at: [-2, '10:50'], action: 'approve' },
      { tahap: 'manager_smbd', at: [-2, '11:05'], action: 'approve' },
    ],
    upload: [-1, '13:50'],
  },
  {
    key: 'done-over', judul: 'Reel Tour Show Unit Pamela', materi: 'Video tour singkat show unit', jenis: 'Video Reel', tipe: 'Softselling', akun: 'DP',
    properti: ['D\'PARAGON PAMELA 2'], tayang: [-1, '15:30'],
    plot: { pic: ANGGRI, bobot: 'minor', prodDay: -2, jamManager: '13:00', plottedAt: [-3, '15:00'] },
    mulai: [-2, '10:30'], submit: [[-2, '12:25']],
    keputusan: [
      { tahap: 'head_multimedia', at: [-2, '12:40'], action: 'approve' },
      { tahap: 'head_dm', at: [-2, '12:55'], action: 'approve' },
      { tahap: 'manager_smbd', at: [-2, '13:10'], action: 'approve' },
    ],
    upload: [-1, '15:50'], // 20 menit setelah Jam Tayang: Over
  },
  {
    key: 'done-revisi', judul: 'Reel Promo Akhir Pekan', materi: 'Reel promo akhir pekan dengan musik tren', jenis: 'Video Reel', tipe: 'Hardselling', akun: 'DJ',
    properti: ['DJURAGAN KAMAR KAYON'], tayang: [-2, '11:00'],
    plot: { pic: GALIH, bobot: 'major', prodDay: -3, jamManager: '14:00', plottedAt: [-4, '15:00'] },
    mulai: [-3, '10:30'], submit: [[-3, '13:25'], [-3, '14:45']],
    keputusan: [
      { tahap: 'head_multimedia', at: [-3, '13:40'], action: 'approve' },
      { tahap: 'head_dm', at: [-3, '13:55'], action: 'reject', tingkat: 'Major', alasan: 'Narasi kurang menonjolkan promo, ganti hook pembuka.' },
      { tahap: 'head_multimedia', at: [-3, '14:55'], action: 'approve' },
      { tahap: 'head_dm', at: [-3, '15:05'], action: 'approve' },
      { tahap: 'manager_smbd', at: [-3, '15:15'], action: 'approve' },
    ],
    upload: [-2, '10:50'],
  },
  // --- sedang berjalan (hari ini) ---
  {
    key: 'produksi-pause-pending', judul: 'Reel Behind The Scene Kantor', materi: 'Cuplikan suasana kerja tim', jenis: 'Video Reel', tipe: 'Intermezzo', akun: 'DP',
    properti: ['MANAJEMEN DPARAGON'], tayang: [2, '10:00'],
    plot: { pic: ANGGRI, bobot: 'minor', prodDay: 0, jamManager: '14:00', plottedAt: [-1, '15:00'] },
    mulai: [0, '11:30'],
    pause: { diajukan: [0, '11:55'], alasan: 'Diminta membantu liputan mendadak untuk Manager.' },
  },
  {
    key: 'produksi-pause-aktif', judul: 'Video Profil Tim Marketing', materi: 'Video profil tim marketing 60 detik', jenis: 'Video Reel', tipe: 'Informatif', akun: 'DP',
    properti: ['Head Quarter Royal Dparagon Land'], tayang: [3, '11:00'],
    plot: { pic: GALIH, bobot: 'major', prodDay: 0, jamManager: '14:30', plottedAt: [-1, '15:00'] },
    mulai: [0, '11:00'],
    pause: { diajukan: [0, '11:15'], alasan: 'Instruksi mendesak: edit video untuk acara direksi.', hm: [0, '11:20'], mgr: [0, '11:30'] },
  },
  {
    key: 'produksi-pause-resume', judul: 'Grafis Infografis Harga KPR', materi: 'Infografis simulasi cicilan KPR', jenis: 'Desain Grafis', tipe: 'Informatif', akun: 'DP',
    properti: ['D\'PARAGON KEMUNING'], tayang: [2, '12:00'],
    plot: { pic: ARIF, bobot: 'major', prodDay: 0, jamManager: '13:00', plottedAt: [-1, '15:00'] },
    mulai: [0, '10:30'],
    pause: { diajukan: [0, '10:45'], alasan: 'Revisi mendadak materi event.', hm: [0, '10:50'], mgr: [0, '11:00'], resume: [0, '11:20'] },
  },
  {
    key: 'approval-hm', judul: 'Poster Open House Seturan', materi: 'Poster open house akhir bulan', jenis: 'Desain Grafis', tipe: 'Hardselling', akun: 'DP',
    properti: ['D\'PARAGON SETURAN 1'], tayang: [3, '10:00'],
    plot: { pic: IKHLASH, bobot: 'minor', prodDay: 1, jamManager: '14:00', plottedAt: [0, '09:00'] },
    mulai: [0, '10:40'], submit: [[0, '11:40']],
  },
  {
    key: 'approval-dm', judul: 'Reel Testimoni Penghuni', materi: 'Testimoni penghuni Djuragan Kamar', jenis: 'Video Reel', tipe: 'Softselling', akun: 'DJ',
    properti: ['DJURAGAN KAMAR AYEM'], tayang: [3, '15:00'],
    plot: { pic: ANGGRI, bobot: 'minor', prodDay: 1, jamManager: '11:00', plottedAt: [-1, '15:00'] },
    mulai: [0, '08:30'], submit: [[0, '10:30']],
    keputusan: [{ tahap: 'head_multimedia', at: [0, '11:45'], action: 'approve' }],
  },
  {
    key: 'approval-manager', judul: 'Reel Tur Fasilitas Cluster', materi: 'Tur fasilitas cluster untuk calon pembeli', jenis: 'Video Reel', tipe: 'Informatif', akun: 'DP',
    properti: ['D\'PARAGON UTTARA'], tayang: [4, '13:00'],
    plot: { pic: GALIH, bobot: 'minor', prodDay: 1, jamManager: '15:00', plottedAt: [-1, '15:00'] },
    mulai: [0, '08:30'], submit: [[0, '10:30']],
    keputusan: [
      { tahap: 'head_multimedia', at: [0, '10:40'], action: 'approve' },
      { tahap: 'head_dm', at: [0, '11:30'], action: 'approve' },
    ],
  },
  {
    key: 'menunggu-unggah', judul: 'Grafis Promo Booking Fee', materi: 'Grafis promo booking fee bulan ini', jenis: 'Desain Grafis', tipe: 'Hardselling', akun: 'DP',
    properti: ['D\'PARAGON TAMBAKBOYO'], tayang: [2, '14:00'],
    plot: { pic: ARIF, bobot: 'minor', prodDay: 1, jamManager: '15:30', plottedAt: [-1, '15:00'] },
    mulai: [0, '08:00'], submit: [[0, '09:00']],
    keputusan: [
      { tahap: 'head_multimedia', at: [0, '09:10'], action: 'approve' },
      { tahap: 'head_dm', at: [0, '09:25'], action: 'approve' },
      { tahap: 'manager_smbd', at: [0, '09:40'], action: 'approve' },
    ],
  },
  {
    key: 'revisi', judul: 'Carousel Legalitas Properti', materi: 'Carousel penjelasan legalitas SHM dan HGB', jenis: 'Desain Grafis', tipe: 'Carousel Informatif', akun: 'DP',
    properti: ['D\'PARAGON CORE'], tayang: [4, '16:00'],
    plot: { pic: IKHLASH, bobot: 'major', prodDay: 2, jamManager: '12:00', plottedAt: [-1, '15:00'] },
    mulai: [0, '08:30'], submit: [[0, '10:30']],
    keputusan: [
      { tahap: 'head_multimedia', at: [0, '10:35'], action: 'approve' },
      { tahap: 'head_dm', at: [0, '11:50'], action: 'reject', tingkat: 'Minor', alasan: 'Warna dan tipografi belum sesuai brand guideline.' },
    ],
  },
  // --- belum mulai ---
  {
    key: 'diplot-belum-mulai', judul: 'Grafis Tips Merawat Rumah', materi: 'Tips merawat rumah saat musim hujan', jenis: 'Desain Grafis', tipe: 'Informatif', akun: 'DP',
    properti: ['D\'PARAGON BEO'], tayang: [2, '16:00'],
    plot: { pic: ARIF, bobot: 'minor', prodDay: 1, jamManager: '11:30', plottedAt: [0, '09:00'] },
  },
  {
    key: 'reschedule-b', judul: 'Reel Update Progres Pembangunan', materi: 'Update progres pembangunan cluster baru', jenis: 'Video Reel', tipe: 'Informatif', akun: 'DP',
    properti: ['D\'PARAGON CERRY'], tayang: [3, '13:00'],
    plot: { pic: GALIH, bobot: 'minor', prodDay: 2, jamManager: '13:00', plottedAt: [0, '09:30'] },
  },
  {
    key: 'reschedule-a', judul: 'Reel Grand Launching Cluster', materi: 'Pengumuman grand launching cluster baru', jenis: 'Video Reel', tipe: 'Hardselling', akun: 'DP',
    properti: ['D\'PARAGON POGUNG F'], tayang: [5, '11:00'],
  },
  {
    key: 'menunggu-plotting', judul: 'Grafis Ucapan Hari Besar', materi: 'Grafis ucapan hari besar nasional', jenis: 'Desain Grafis', tipe: 'Intermezzo', akun: 'DJ',
    properti: ['DJURAGAN KAMAR AYEM'], tayang: [4, '10:00'],
  },
  {
    key: 'padat-1', judul: 'Grafis Daftar Unit Tersedia', materi: 'Daftar unit tersedia minggu ini', jenis: 'Desain Grafis', tipe: 'Informatif', akun: 'DP',
    properti: ['D\'PARAGON PERUMNAS'], tayang: [6, '09:00'],
  },
  {
    key: 'padat-2', judul: 'Reel Edukasi Skema Pembayaran', materi: 'Edukasi skema pembayaran cash dan KPR', jenis: 'Video Reel', tipe: 'Informatif', akun: 'DP',
    properti: ['D\'PARAGON KUSUMANEGARA'], tayang: [6, '13:00'],
  },
  {
    key: 'belum-jam-tayang', judul: 'Reel Rencana Konten Bulan Depan', materi: 'Ide konten bulan depan, menunggu Jam Tayang', jenis: 'Video Reel', tipe: 'Intermezzo', akun: 'DP',
    properti: ['D\'PARAGON BEO'], tanggalDay: 7,
  },
  // --- Non-Sosmed ---
  {
    key: 'nonsosmed-progress', judul: 'Banner Event Internal', materi: 'Banner untuk acara internal perusahaan', jenis: 'Desain Grafis', tipe: 'Informatif', akun: 'DP',
    properti: ['MANAJEMEN DPARAGON'], kategori: 'non_sosmed', tanggalDay: 3,
    nonSosmed: { pic: IKHLASH, prodDay: 0 }, mulai: [0, '11:00'],
  },
  {
    key: 'nonsosmed-done', judul: 'Video Dokumentasi Rapat Tahunan', materi: 'Dokumentasi rapat tahunan untuk arsip', jenis: 'Video Reel', tipe: 'Informatif', akun: 'DJ',
    properti: ['MANAJEMEN DJURAGAN KAMAR'], kategori: 'non_sosmed', tanggalDay: -1,
    nonSosmed: { pic: ANGGRI, prodDay: -1 }, mulai: [-1, '09:00'], submit: [[-1, '11:00']],
    keputusan: [
      { tahap: 'head_multimedia', at: [-1, '11:10'], action: 'approve' },
      { tahap: 'head_dm', at: [-1, '11:20'], action: 'approve' },
      { tahap: 'manager_smbd', at: [-1, '11:30'], action: 'approve' },
    ],
  },
];

/** Permintaan Reschedule yang menunggu keputusan Manager BDSM: kedua konten belum Mulai. */
export const RESCHEDULE_SPECS = [
  { a: 'reschedule-a', b: 'reschedule-b', requester: DEMO_USERS.headDm, role: 'head_dm' as const, alasan: 'Grand launching dimajukan, Jam Tayang update progres perlu ditukar.', diajukan: [0, '11:45'] as At },
];

// ---------- pembangun ----------

/** Hasil pemrosesan keputusan untuk satu konten: baris tahap, persetujuan, status akhir. */
function jalankanAlur(a: {
  spec: Spec;
  at: (x: At) => Date;
  plan: PlanTahap[];
  jenis: Jenis;
  pic: string;
  plottedAt: Date | null;
  mulaiAt: Date | null;
  jamTayang: Date | null;
  batasProduksiOverride: Date | null;
  nextSubmissionId: () => number;
  kontenKey: string;
}) {
  const { spec } = a;
  const sosmed = spec.kategori !== 'non_sosmed';
  const submits = (spec.submit ?? []).map(x => a.at(x));
  const kept = spec.keputusan ?? [];
  const tahap: DemoTahap[] = [];
  const submissions: DemoSubmission[] = [];
  const approvals: DemoApproval[] = [];

  const rencana = (k: TahapKode) => a.plan.find(p => p.tahap === k);
  const durasiOf = (k: TahapKode): number => (k === 'produksi' ? rencana('produksi')?.durasi ?? 0 : WAKTU_TAHAPAN[k as keyof typeof WAKTU_TAHAPAN] ?? 15);

  const baris = (attempt: number, kode: TahapKode, over?: Partial<DemoTahap>): DemoTahap => {
    const r = attempt === 1 ? rencana(kode) : undefined;
    const row: DemoTahap = {
      attempt, tahap: kode, durasi: over?.durasi ?? r?.durasi ?? durasiOf(kode), tingkatRevisi: null,
      rencanaMulai: r?.mulai ?? null, rencanaSelesai: r?.selesai ?? null,
      tersediaAt: null, mulaiAt: null, selesaiAt: null, batasAt: null, hasil: null, overMenit: null, keputusan: null, actor: null,
      ...over,
    };
    tahap.push(row);
    return row;
  };
  const tutup = (row: DemoTahap, at: Date, actor: string, keputusan: 'approve' | 'reject' | null = null) => {
    const s = statusSla(at, row.batasAt);
    row.selesaiAt = at; row.hasil = s.hasil; row.overMenit = s.overMenit; row.keputusan = keputusan; row.actor = actor;
    row.mulaiAt = row.mulaiAt ?? row.tersediaAt;
  };

  // Rencana siklus 1 untuk semua tahap Sosmed yang diplot
  if (sosmed && a.plottedAt) {
    for (const p of a.plan) baris(1, p.tahap);
    const prod = tahap.find(t => t.tahap === 'produksi')!;
    prod.tersediaAt = a.plottedAt;
    prod.batasAt = a.batasProduksiOverride ?? prod.rencanaSelesai;
    prod.mulaiAt = a.mulaiAt;
  }

  const kirimKe = (by: string, at: Date): DemoSubmission => {
    const s: DemoSubmission = { id: a.nextSubmissionId(), at, link: `https://drive.google.com/drive/folders/demo-${a.kontenKey}-v${submissions.length + 1}`, by };
    submissions.push(s);
    return s;
  };

  let attempt = 1;
  let status = a.mulaiAt ? 'on_progress' : 'to_do';
  let lastSub: DemoSubmission | null = null;
  let kelebihan: number | null = null;

  const bukaApproval = (kode: TahapKode, at: Date) => {
    const first = rencana(kode);
    const row = attempt === 1 ? tahap.find(t => t.attempt === 1 && t.tahap === kode) : undefined;
    const target = row ?? baris(attempt, kode, { durasi: WAKTU_TAHAPAN[kode as keyof typeof WAKTU_TAHAPAN] });
    target.tersediaAt = at;
    target.batasAt = approvalBatas({ tersedia: at, rencanaMulai: attempt === 1 ? first?.mulai ?? null : null, durasi: target.durasi, siklusPertama: attempt === 1 });
  };

  const picUser = a.pic;
  let subIdx = 0;
  const submitBerikut = () => {
    const at = submits[subIdx++];
    if (!at) return null;
    lastSub = kirimKe(picUser, at);
    return at;
  };

  // submit pertama menutup produksi (Sosmed) dan membuka Head Multimedia
  const first = submitBerikut();
  if (first) {
    if (sosmed && a.plottedAt) tutup(tahap.find(t => t.tahap === 'produksi')!, first, picUser);
    if (sosmed && a.plottedAt) bukaApproval('head_multimedia', first);
    status = 'pending_head_multimedia';
  }

  for (const d of kept) {
    const at = a.at(d.at);
    const idx = APPROVAL_TAHAP.indexOf(d.tahap);
    const approver = ROLE_USER[d.tahap];
    if (sosmed && a.plottedAt) {
      const row = tahap.find(t => t.attempt === attempt && t.tahap === d.tahap && !t.selesaiAt)!;
      tutup(row, at, approver, d.action);
    }
    approvals.push({ submissionId: lastSub ? (lastSub as DemoSubmission).id : null, at, tahap: (idx + 1) as 1 | 2 | 3, role: d.tahap, action: d.action, by: approver, alasan: d.alasan ?? null });
    if (d.action === 'approve') {
      const next = APPROVAL_TAHAP[idx + 1];
      if (next) {
        if (sosmed && a.plottedAt) bukaApproval(next, at);
        status = `pending_${next}`;
      } else {
        status = sosmed ? 'waiting_publish' : 'done';
        if (sosmed && a.plottedAt) {
          const row = tahap.find(t => t.tahap === 'unggah')!;
          row.tersediaAt = at;
          row.batasAt = unggahBatas({ tersedia: at, jamTayang: a.jamTayang ?? at, durasi: row.durasi });
        }
      }
    } else {
      status = `rejected_${d.tahap}`;
      if (sosmed && a.plottedAt && d.tingkat) {
        const dur = REVISI_MENIT[a.jenis][d.tingkat];
        const rev = baris(attempt, 'revisi', { durasi: dur, tingkatRevisi: d.tingkat, tersediaAt: at, batasAt: addMinutes(at, dur) });
        const re = submitBerikut();
        if (re) {
          tutup(rev, re, picUser);
          attempt += 1;
          bukaApproval('head_multimedia', re);
          status = 'pending_head_multimedia';
        }
      } else {
        const re = submitBerikut();
        if (re) { attempt += 1; status = 'pending_head_multimedia'; }
      }
    }
  }

  const uploads: { at: Date; by: string; bukti: string }[] = [];
  if (spec.upload && sosmed) {
    const at = a.at(spec.upload);
    const row = tahap.find(t => t.tahap === 'unggah')!;
    tutup(row, at, DEMO_USERS.staffSosmed);
    kelebihan = a.jamTayang ? Math.max(0, Math.ceil((at.getTime() - a.jamTayang.getTime()) / 60000)) : 0;
    status = 'done';
    uploads.push({ at, by: DEMO_USERS.staffSosmed, bukti: '' });
  }

  return { tahap, submissions, approvals, uploads, status, attempt, kelebihan };
}

const PLATFORMS = ['Meta Ads', 'Tiktok Ads'];

export function buildDemoSeed(realNow: Date): DemoSeed {
  const simNow = demoSimNow(realNow);
  const hari = (n: number) => wibDateStr(addMinutes(simNow, n * 24 * 60));
  const at = ([d, hm]: At) => toWib(hari(d), hm);
  let submissionSeq = 0;
  let pauseSeq = 0;
  const nextSubmissionId = () => ++submissionSeq;

  const kontens: DemoKonten[] = SPECS.map((spec, i) => {
    const id = i + 1;
    const sosmed = spec.kategori !== 'non_sosmed';
    const jamTayang = spec.tayang ? at(spec.tayang) : null;
    const plotted = !!spec.plot;
    const plottedAt = spec.plot ? at(spec.plot.plottedAt) : null;
    const pic = spec.plot?.pic ?? spec.nonSosmed?.pic ?? null;
    const durasi: Durasi | null = spec.plot
      ? { produksi: BOBOT_MENIT[spec.jenis][spec.plot.bobot], ...WAKTU_TAHAPAN }
      : null;

    let plan: PlanTahap[] = [];
    let warnings: string[] = [];
    if (spec.plot && durasi && jamTayang && plottedAt) {
      const r = computePlan({ tanggalProduksi: hari(spec.plot.prodDay), jamManager: spec.plot.jamManager, jamTayang, durasi, now: plottedAt });
      plan = r.tahap;
      warnings = r.warnings;
    }

    // Pause: batas produksi bergeser setelah Resume (sisa waktu dibekukan saat Manager menyetujui)
    let pause: DemoPause | null = null;
    let batasOverride: Date | null = null;
    if (spec.pause && pic && plan.length) {
      const p = spec.pause;
      const prodBatas = plan.find(t => t.tahap === 'produksi')!.selesai;
      const diajukanAt = at(p.diajukan);
      const hmAt = p.hm ? at(p.hm) : null;
      const mgrAt = p.mgr ? at(p.mgr) : null;
      const resumeAt = p.resume ? at(p.resume) : null;
      const sisa = mgrAt ? sisaProduksiSaatDisetujui(prodBatas, mgrAt) : null;
      const keputusan: DemoPause['keputusan'] = [];
      if (hmAt) keputusan.push({ role: 'head_multimedia', by: DEMO_USERS.headMultimedia, at: hmAt, keputusan: 'approve' });
      if (mgrAt) keputusan.push({ role: 'manager_smbd', by: DEMO_USERS.manager, at: mgrAt, keputusan: 'approve' });
      if (resumeAt && sisa !== null) batasOverride = addMinutes(resumeAt, sisa);
      pause = {
        id: ++pauseSeq, attempt: 1, tahap: 'produksi', pic, alasan: p.alasan,
        status: resumeAt ? 'dilanjutkan' : mgrAt ? 'disetujui' : hmAt ? 'pending_manager_smbd' : 'pending_head_multimedia',
        diajukanAt, sisaMenit: sisa, disetujuiAt: mgrAt, dilanjutkanAt: resumeAt, keputusan,
        segmen: mgrAt ? [{ pic, mulaiAt: mgrAt, selesaiAt: resumeAt }] : [],
      };
    }

    const alur = jalankanAlur({
      spec, at, plan, jenis: spec.jenis, pic: pic ?? '', plottedAt, mulaiAt: spec.mulai ? at(spec.mulai) : null, jamTayang,
      batasProduksiOverride: batasOverride, nextSubmissionId, kontenKey: spec.key,
    });

    let status = alur.status;
    if (sosmed && !plotted) status = jamTayang ? 'menunggu_plotting' : 'belum_ada_jam_tayang';
    else if (sosmed && !spec.mulai) status = 'to_do';
    const sedangPause = pause?.status === 'disetujui';

    const platforms = sosmed ? PLATFORMS : [];
    const platformLinks: Record<string, string> = {};
    const uploads = alur.uploads.map(u => {
      for (const p of platforms) platformLinks[p] = `https://www.instagram.com/p/demo-${spec.key}-${p === 'Meta Ads' ? 'meta' : 'tiktok'}`;
      return { ...u, bukti: platforms.map(p => `${p}: ${platformLinks[p]}`).join('; ') };
    });

    const prodDay = spec.plot?.prodDay ?? spec.nonSosmed?.prodDay;
    const tanggalTayang = jamTayang ? wibDateStr(jamTayang) : spec.tanggalDay !== undefined ? hari(spec.tanggalDay) : null;

    return {
      id, key: spec.key, judul: spec.judul, materi: spec.materi, catatan: `Data demo (${spec.key})`,
      kategori: sosmed ? 'sosmed' : 'non_sosmed', jenis: spec.jenis, tipe: spec.tipe, akun: spec.akun,
      platforms, insights: i % 2 === 0 ? ['Reach'] : ['CTA'],
      tipeLokasi: spec.kota ? 'kota' : 'lokasi', lokasiKota: spec.kota ?? null, properti: spec.properti,
      workflowStatus: status, tanggalTayang, jamTayang,
      tanggalProduksi: prodDay !== undefined ? hari(prodDay) : null,
      jamManager: spec.plot ? toWib(hari(spec.plot.prodDay), spec.plot.jamManager) : null,
      bobot: spec.plot?.bobot ?? null, pic, plottedAt, plottingWarnings: warnings,
      mulaiAt: spec.mulai ? at(spec.mulai) : null,
      currentAttempt: alur.attempt, kelebihanTayangMenit: alur.kelebihan,
      sedangPause, linkKonten: uploads.length ? platformLinks[platforms[0]] : null,
      createdAt: addMinutes(simNow, -7 * 24 * 60 + i * 30),
      plan, tahap: alur.tahap, submissions: alur.submissions, approvals: alur.approvals, uploads, platformLinks, pause,
    };
  });

  const byKey = new Map(kontens.map(k => [k.key, k]));
  const reschedules: DemoReschedule[] = RESCHEDULE_SPECS.map((r, i) => {
    const a = byKey.get(r.a)!;
    const b = byKey.get(r.b)!;
    return {
      id: i + 1, kontenAId: a.id, kontenBId: b.id, requester: r.requester, requesterRole: r.role, alasan: r.alasan,
      jamALama: a.jamTayang as Date, jamBLama: b.jamTayang as Date, diajukanAt: at(r.diajukan),
    };
  });

  return { simNow, offsetSeconds: Math.round((simNow.getTime() - realNow.getTime()) / 1000), kontens, reschedules };
}

// ---------- SQL ----------

const str = (v: string | null | undefined) => (v === null || v === undefined ? 'NULL' : `'${v.replace(/'/g, "''")}'`);
const ts = (d: Date | null | undefined) => (d ? `'${d.toISOString()}'::timestamptz` : 'NULL');
const num = (n: number | null | undefined) => (n === null || n === undefined ? 'NULL' : String(n));
const bool = (b: boolean) => (b ? 'TRUE' : 'FALSE');

const subUser = (name: string | null) => (name ? `(SELECT id FROM users WHERE name = ${str(name)})` : 'NULL');
const subPic = (name: string | null) => (name ? `(SELECT id FROM master_pic WHERE nama = ${str(name)})` : 'NULL');

/** SQL tambahan setelah schema.sql + seed.sql: data demo. Satu string multi-statement, id eksplisit (tabel baru dibuat ulang tiap reset). */
export function buildDemoSeedSql(realNow: Date): string {
  const seed = buildDemoSeed(realNow);
  const out: string[] = [];
  out.push(`UPDATE sim_clock SET offset_seconds = ${seed.offsetSeconds}, frozen_at = NULL WHERE id = 1;`);

  for (const k of seed.kontens) {
    const jenis = `(SELECT id FROM master_jenis_konten WHERE nama = ${str(k.jenis)})`;
    const bobot = k.bobot
      ? `(SELECT b.id FROM master_bobot_task b JOIN master_jenis_konten j ON j.id = b.jenis_konten_id WHERE j.nama = ${str(k.jenis)} AND b.bobot = ${str(k.bobot)})`
      : 'NULL';
    out.push(
      `INSERT INTO konten (id, judul, tanggal_tayang, tanggal_produksi, akun_id, jenis_konten_id, tipe_konten_id, pic_id, tipe_lokasi, lokasi_kota, ` +
        `workflow_status, materi, catatan, link_konten, jam_tayang, jam_manager, bobot_id, plotted_at, plotted_by, plotting_warnings, mulai_at, ` +
        `current_attempt, kelebihan_tayang_menit, kategori, sedang_pause, created_at) VALUES (` +
        `${k.id}, ${str(k.judul)}, ${k.tanggalTayang ? str(k.tanggalTayang) : 'NULL'}, ${k.tanggalProduksi ? str(k.tanggalProduksi) : 'NULL'}, ` +
        `(SELECT id FROM master_akun WHERE nama = ${str(k.akun)}), ${jenis}, (SELECT id FROM master_tipe_konten WHERE nama = ${str(k.tipe)}), ${subPic(k.pic)}, ` +
        `${str(k.tipeLokasi)}, ${str(k.lokasiKota)}, ${str(k.workflowStatus)}, ${str(k.materi)}, ${str(k.catatan)}, ${str(k.linkKonten)}, ` +
        `${ts(k.jamTayang)}, ${ts(k.jamManager)}, ${bobot}, ${ts(k.plottedAt)}, ${k.plottedAt ? subUser(DEMO_USERS.headMultimedia) : 'NULL'}, ` +
        `${str(JSON.stringify(k.plottingWarnings))}::jsonb, ${ts(k.mulaiAt)}, ${k.currentAttempt}, ${num(k.kelebihanTayangMenit)}, ${str(k.kategori)}, ${bool(k.sedangPause)}, ${ts(k.createdAt)});`
    );
    if (k.pic) out.push(`INSERT INTO konten_pic (konten_id, pic_id) VALUES (${k.id}, ${subPic(k.pic)});`);
    for (const p of k.platforms) {
      out.push(`INSERT INTO konten_platform (konten_id, platform_id, link_upload) VALUES (${k.id}, (SELECT id FROM master_platform WHERE nama = ${str(p)}), ${str(k.platformLinks[p] ?? null)});`);
    }
    for (const t of k.insights) {
      out.push(`INSERT INTO konten_target_insights (konten_id, target_insight_id) VALUES (${k.id}, (SELECT id FROM master_target_insight WHERE nama = ${str(t)}));`);
    }
    for (const p of k.properti) {
      out.push(`INSERT INTO konten_properti (konten_id, properti_id) SELECT ${k.id}, MIN(id) FROM master_properti WHERE nama = ${str(p)} HAVING COUNT(*) > 0;`);
    }
    for (const s of k.submissions) {
      out.push(`INSERT INTO konten_link_submissions (id, konten_id, tahap, link, submitted_by_user_id, created_at) VALUES (${s.id}, ${k.id}, 1, ${str(s.link)}, ${subUser(s.by)}, ${ts(s.at)});`);
    }
    for (const a of k.approvals) {
      out.push(
        `INSERT INTO konten_approvals (konten_id, approver_user_id, submission_id, tahap, tipe, action, alasan, created_at) VALUES ` +
          `(${k.id}, ${subUser(a.by)}, ${num(a.submissionId)}, ${a.tahap}, ${str(a.role)}, ${str(a.action)}, ${str(a.alasan)}, ${ts(a.at)});`
      );
    }
    for (const u of k.uploads) {
      out.push(`INSERT INTO konten_uploads (konten_id, uploader_user_id, tipe, bukti, created_at) VALUES (${k.id}, ${subUser(u.by)}, 'sosmed', ${str(u.bukti)}, ${ts(u.at)});`);
    }
    for (const t of k.tahap) {
      out.push(
        `INSERT INTO konten_tahap (konten_id, attempt, tahap, durasi_menit, tingkat_revisi, rencana_mulai, rencana_selesai, tersedia_at, mulai_at, selesai_at, batas_at, hasil, over_menit, keputusan, actor_user_id) VALUES ` +
          `(${k.id}, ${t.attempt}, ${str(t.tahap)}, ${t.durasi}, ${str(t.tingkatRevisi)}, ${ts(t.rencanaMulai)}, ${ts(t.rencanaSelesai)}, ${ts(t.tersediaAt)}, ` +
          `${ts(t.mulaiAt)}, ${ts(t.selesaiAt)}, ${ts(t.batasAt)}, ${str(t.hasil)}, ${num(t.overMenit)}, ${str(t.keputusan)}, ${subUser(t.actor)});`
      );
    }
    if (k.pause) {
      const p = k.pause;
      out.push(
        `INSERT INTO konten_pause (id, konten_id, attempt, tahap, pic_user_id, alasan, status, diajukan_at, sisa_menit, disetujui_at, dilanjutkan_at) VALUES ` +
          `(${p.id}, ${k.id}, ${p.attempt}, ${str(p.tahap)}, ${subUser(p.pic)}, ${str(p.alasan)}, ${str(p.status)}, ${ts(p.diajukanAt)}, ${num(p.sisaMenit)}, ${ts(p.disetujuiAt)}, ${ts(p.dilanjutkanAt)});`
      );
      for (const d of p.keputusan) {
        out.push(`INSERT INTO konten_pause_tahap (pause_id, role, keputusan, approver_user_id, diputuskan_at) VALUES (${p.id}, ${str(d.role)}, ${str(d.keputusan)}, ${subUser(d.by)}, ${ts(d.at)});`);
      }
      for (const s of p.segmen) {
        out.push(`INSERT INTO konten_pause_segmen (pause_id, konten_id, pic_user_id, mulai_at, selesai_at) VALUES (${p.id}, ${k.id}, ${subUser(s.pic)}, ${ts(s.mulaiAt)}, ${ts(s.selesaiAt)});`);
      }
    }
  }

  for (const r of seed.reschedules) {
    out.push(
      `INSERT INTO konten_reschedule (id, konten_a_id, konten_b_id, requester_user_id, requester_role, alasan, status, jam_a_lama, jam_b_lama, diajukan_at) VALUES ` +
        `(${r.id}, ${r.kontenAId}, ${r.kontenBId}, ${subUser(r.requester)}, ${str(r.requesterRole)}, ${str(r.alasan)}, 'menunggu', ${ts(r.jamALama)}, ${ts(r.jamBLama)}, ${ts(r.diajukanAt)});`
    );
  }

  out.push(
    `SELECT setval(pg_get_serial_sequence('konten', 'id'), ${seed.kontens.length});`,
    `SELECT setval(pg_get_serial_sequence('konten_link_submissions', 'id'), GREATEST(1, (SELECT COALESCE(MAX(id), 1) FROM konten_link_submissions)));`,
    `SELECT setval(pg_get_serial_sequence('konten_pause', 'id'), GREATEST(1, (SELECT COALESCE(MAX(id), 1) FROM konten_pause)));`,
    `SELECT setval(pg_get_serial_sequence('konten_reschedule', 'id'), GREATEST(1, (SELECT COALESCE(MAX(id), 1) FROM konten_reschedule)));`
  );
  return out.join('\n');
}
