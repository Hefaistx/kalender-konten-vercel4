// Logika Service Level Waktu Approval Task Kalender Konten.
// Modul murni (tanpa DB) supaya bisa diuji terpisah dan dipakai di server maupun client.
// Konsep: lihat "Konsep Service Level Approval Task Kalender Konten".

export const TZ_OFFSET = '+07:00'; // WIB, tanpa DST
export const WORK_START = '08:00';
export const WORK_END = '16:00';
const MIN = 60_000;

export type TahapKode =
  | 'produksi'
  | 'head_multimedia'
  | 'head_dm'
  | 'manager_smbd'
  | 'revisi'
  | 'unggah';

export const TAHAP_LABEL: Record<TahapKode, string> = {
  produksi: 'Produksi',
  head_multimedia: 'Approval Head Multimedia',
  head_dm: 'Approval Head Digital Marketing',
  manager_smbd: 'Approval Manager BDSM',
  revisi: 'Revisi',
  unggah: 'Upload Publikasi',
};

export const APPROVAL_TAHAP: TahapKode[] = ['head_multimedia', 'head_dm', 'manager_smbd'];

export const TAHAP_BY_STATUS: Record<string, TahapKode> = {
  pending_head_multimedia: 'head_multimedia',
  pending_head_dm: 'head_dm',
  pending_manager_smbd: 'manager_smbd',
};

// ---------- waktu (WIB) ----------

const pad = (n: number) => String(n).padStart(2, '0');

/** Tanggal 'YYYY-MM-DD' dan jam 'HH:mm' (WIB) menjadi Date. */
export function toWib(dateStr: string, hhmm: string): Date {
  return new Date(`${dateStr}T${hhmm}:00${TZ_OFFSET}`);
}

function wibParts(d: Date) {
  const shifted = new Date(d.getTime() + 7 * 60 * MIN);
  return {
    y: shifted.getUTCFullYear(),
    mo: shifted.getUTCMonth() + 1,
    d: shifted.getUTCDate(),
    h: shifted.getUTCHours(),
    mi: shifted.getUTCMinutes(),
  };
}

export function wibDateStr(d: Date): string {
  const p = wibParts(d);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}`;
}

export function wibHHmm(d: Date): string {
  const p = wibParts(d);
  return `${pad(p.h)}:${pad(p.mi)}`;
}

/** 'DD-MM-YYYY HH:mm' (WIB). */
export function fmtWib(v: Date | string | null | undefined): string {
  if (!v) return '-';
  const d = typeof v === 'string' ? new Date(v) : v;
  if (Number.isNaN(d.getTime())) return '-';
  const p = wibParts(d);
  return `${pad(p.d)}-${pad(p.mo)}-${p.y} ${pad(p.h)}:${pad(p.mi)}`;
}

/** Peringatan saat PIC menekan Mulai sebelum jam rencana mulai produksi; null bila sudah waktunya atau tidak ada rencana. */
export function peringatanMulaiAwal(rencanaMulai: Date | string | null | undefined, now: Date | string | null | undefined): string | null {
  if (!rencanaMulai || !now) return null;
  const r = new Date(rencanaMulai);
  const n = new Date(now);
  if (Number.isNaN(r.getTime()) || Number.isNaN(n.getTime()) || n >= r) return null;
  const tgl = wibDateStr(r) === wibDateStr(n) ? '' : `${wibDateStr(r).split('-').reverse().join('-')} `;
  return `Jadwal produksi baru mulai pukul ${tgl}${wibHHmm(r)} WIB, sekarang ${wibHHmm(n)} WIB.

` +
    `Setelah Mulai ditekan, plotting (PIC, bobot, tanggal produksi) terkunci dan tidak bisa diubah Head Multimedia. Mulai sekarang?`;
}

export function fmtJam(v: Date | string | null | undefined): string {
  if (!v) return '-';
  const d = typeof v === 'string' ? new Date(v) : v;
  if (Number.isNaN(d.getTime())) return '-';
  return wibHHmm(d);
}

export function addMinutes(d: Date, minutes: number): Date {
  return new Date(d.getTime() + minutes * MIN);
}

export function diffMinutes(a: Date, b: Date): number {
  return (a.getTime() - b.getTime()) / MIN;
}

/** Selisih menit (dibulatkan ke atas) bila `selesai` melewati `batas`, selain itu 0. */
export function overMinutes(selesai: Date, batas: Date): number {
  const diff = diffMinutes(selesai, batas);
  return diff > 0 ? Math.ceil(diff) : 0;
}

export type StatusSla = 'on_time' | 'over';

/** Status SLA sebuah tahap: Over bila selesai setelah batasnya, selesai tepat di batas masih On-time. */
export function statusSla(selesai: Date, batas: Date | null | undefined): { hasil: StatusSla; overMenit: number } {
  const over = batas ? overMinutes(selesai, batas) : 0;
  return { hasil: over > 0 ? 'over' : 'on_time', overMenit: over };
}

export type StatusTayang = 'tepat_waktu' | 'terlambat' | 'diperkirakan_terlambat' | 'berjalan';

export const STATUS_TAYANG_LABEL: Record<StatusTayang, string> = {
  tepat_waktu: 'On-time',
  terlambat: 'Over',
  diperkirakan_terlambat: 'Diperkirakan Over',
  berjalan: 'Berjalan',
};

/** Status tayang konten: hanya soal jam tayang. `now` diberikan eksplisit (waktu simulasi). */
export function statusTayangKonten(a: {
  now: Date;
  workflowStatus: string;
  jamTayang: Date | null;
  kelebihanTayangMenit: number | null;
  melewatiJamTayang: boolean;
}): StatusTayang {
  if (a.workflowStatus === 'done' || a.workflowStatus === 'taken_down') {
    return (a.kelebihanTayangMenit ?? 0) > 0 ? 'terlambat' : 'tepat_waktu';
  }
  if (a.jamTayang && a.now > a.jamTayang) return 'terlambat';
  return a.melewatiJamTayang ? 'diperkirakan_terlambat' : 'berjalan';
}

export function fmtDurasi(minutes: number): string {
  const m = Math.round(Math.abs(minutes));
  if (m < 60) return `${m} menit`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r === 0 ? `${h} jam` : `${h} jam ${r} menit`;
}

// ---------- rencana (hitung mundur dari jam Manager) ----------

export type Durasi = {
  produksi: number;
  head_multimedia: number;
  head_dm: number;
  manager_smbd: number;
  unggah: number;
};

export type PlanTahap = { tahap: TahapKode; durasi: number; mulai: Date; selesai: Date };

export type PlanInput = {
  tanggalProduksi: string; // 'YYYY-MM-DD'
  jamManager: string; // 'HH:mm'
  jamTayang: Date;
  durasi: Durasi;
  now: Date;
};

export type PlanResult = { tahap: PlanTahap[]; errors: string[]; warnings: string[] };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Jadwal rencana dipecah menjadi dua blok yang masing-masing dihitung mundur dari titik acuannya:
 * - Pengerjaan, dari jam approval Manager (M): Manager [M, M+A], Head DM [M-A, M],
 *   Head Multimedia [M-A-A, M-A], Produksi [.. - P, ..].
 * - Publikasi, dari jam tayang (T): Staff Sosmed [T-U, T], U = durasi unggah.
 * Selisih antara selesai Manager dan awal jadwal upload hanyalah jeda, bukan pekerjaan siapa pun.
 */
export function computePlan(input: PlanInput): PlanResult {
  const { tanggalProduksi, jamManager, jamTayang, durasi, now } = input;
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!YMD.test(tanggalProduksi || '')) errors.push('Tanggal produksi wajib diisi.');
  if (!HHMM.test(jamManager || '')) errors.push('Jam approval Manager wajib diisi (format HH:mm).');
  if (errors.length) return { tahap: [], errors, warnings };

  const M = toWib(tanggalProduksi, jamManager);
  const mgrEnd = addMinutes(M, durasi.manager_smbd);
  const dmStart = addMinutes(M, -durasi.head_dm);
  const hmStart = addMinutes(dmStart, -durasi.head_multimedia);
  const prodEnd = hmStart;
  const prodStart = addMinutes(prodEnd, -durasi.produksi);

  const tahap: PlanTahap[] = [
    { tahap: 'produksi', durasi: durasi.produksi, mulai: prodStart, selesai: prodEnd },
    { tahap: 'head_multimedia', durasi: durasi.head_multimedia, mulai: hmStart, selesai: dmStart },
    { tahap: 'head_dm', durasi: durasi.head_dm, mulai: dmStart, selesai: M },
    { tahap: 'manager_smbd', durasi: durasi.manager_smbd, mulai: M, selesai: mgrEnd },
    { tahap: 'unggah', durasi: durasi.unggah, mulai: addMinutes(jamTayang, -durasi.unggah), selesai: jamTayang },
  ];
  const uploadMulai = addMinutes(jamTayang, -durasi.unggah);

  const hariIni = wibDateStr(now);
  const tanggalTayang = wibDateStr(jamTayang);
  const lantai = toWib(tanggalProduksi, WORK_START);
  const tutup = toWib(tanggalProduksi, WORK_END);

  if (tanggalProduksi < hariIni) {
    errors.push(`Tanggal produksi ${tanggalProduksi} sudah lewat (hari ini ${hariIni}).`);
  }
  if (tanggalProduksi >= tanggalTayang) {
    errors.push(
      `Tanggal produksi ${tanggalProduksi} harus lebih awal dari tanggal tayang ${tanggalTayang}. ` +
        `Pilih tanggal produksi paling lambat satu hari sebelum tanggal tayang.`
    );
  }
  if (prodStart < lantai) {
    errors.push(
      `Jam mulai produksi rencana ${wibHHmm(prodStart)} lebih awal dari ${WORK_START}. ` +
        `Majukan jam Manager atau pindahkan tanggal produksi ke hari kerja sebelumnya.`
    );
  }
  if (mgrEnd > uploadMulai) {
    const terlambatNya = wibHHmm(addMinutes(uploadMulai, -durasi.manager_smbd));
    const selesaiManager = `approval Manager selesai ${wibHHmm(mgrEnd)} (${wibHHmm(M)} + ${durasi.manager_smbd} menit)`;
    const jendela = `jadwal upload dimulai ${wibHHmm(uploadMulai)} (jam tayang ${wibHHmm(jamTayang)} - ${durasi.unggah} menit)`;
    errors.push(
      mgrEnd > jamTayang
        ? `Jam Manager ${wibHHmm(M)} melewati jam tayang ${wibHHmm(jamTayang)}: ${selesaiManager}, sedangkan ${jendela}. ` +
            `Jam Manager paling lambat ${terlambatNya}.`
        : `Jam Manager terlalu dekat dengan jam tayang: ${selesaiManager}, sedangkan ${jendela}. ` +
            `Jam Manager paling lambat ${terlambatNya}.`
    );
  }
  if (prodEnd <= now) {
    errors.push(`Batas produksi ${fmtWib(prodEnd)} sudah lewat dari waktu sekarang ${fmtWib(now)}.`);
  } else if (prodStart < now) {
    warnings.push(
      `Jam mulai produksi rencana ${wibHHmm(prodStart)} sudah lewat; tersisa ${fmtDurasi(diffMinutes(prodEnd, now))} ` +
        `dari ${fmtDurasi(durasi.produksi)} yang dibutuhkan.`
    );
  }

  for (const t of tahap) {
    if (t.tahap === 'unggah') continue;
    if (t.selesai > tutup) {
      warnings.push(`${TAHAP_LABEL[t.tahap]} selesai ${wibHHmm(t.selesai)}, melewati jam kerja ${WORK_END}.`);
    }
  }

  return { tahap, errors, warnings };
}

// ---------- bentrok jadwal plotting ----------

export type JendelaLain = { judul: string; picNama?: string; jenis?: 'produksi' | 'revisi'; mulai: Date; selesai: Date };

/** Dua jendela waktu bentrok bila beririsan; bersentuhan (selesai = mulai) tidak dihitung bentrok. */
export function jendelaBentrok(aMulai: Date, aSelesai: Date, bMulai: Date, bSelesai: Date): boolean {
  return aMulai < bSelesai && bMulai < aSelesai;
}

/** Blokir (error): jendela produksi PIC beririsan dengan jendela produksi konten lain milik PIC yang sama. */
export function picBentrokErrors(prod: { mulai: Date; selesai: Date }, lain: JendelaLain[]): string[] {
  return lain
    .filter(o => jendelaBentrok(prod.mulai, prod.selesai, o.mulai, o.selesai))
    .map(
      o =>
        `Jadwal produksi bentrok: PIC ${o.picNama ?? ''} sudah mengerjakan "${o.judul}" ` +
        `(${o.jenis === 'revisi' ? 'revisi' : 'produksi'} ${wibHHmm(o.mulai)}-${wibHHmm(o.selesai)}). ` +
        `Pilih PIC lain atau geser jam agar tidak beririsan.`
    );
}

/** Peringatan saja: jendela approval beririsan dengan konten lain pada approver yang sama. */
export function approvalBentrokWarnings(tahap: PlanTahap, lain: JendelaLain[]): string[] {
  return lain
    .filter(o => jendelaBentrok(tahap.mulai, tahap.selesai, o.mulai, o.selesai))
    .map(o => `${TAHAP_LABEL[tahap.tahap]} bentrok dengan "${o.judul}" (${wibHHmm(o.mulai)}-${wibHHmm(o.selesai)}).`);
}

// ---------- jam SLA tiap tahap ----------

/**
 * Batas approval: jam SLA mulai ketika konten tersedia untuk approver, tetapi pada siklus pertama
 * tidak lebih awal dari mulai rencana tahap itu. Batas = jam mulai + durasi dari master.
 */
export function approvalBatas(a: {
  tersedia: Date;
  rencanaMulai?: Date | null;
  durasi: number;
  siklusPertama: boolean;
}): Date {
  const mulai =
    a.siklusPertama && a.rencanaMulai && a.rencanaMulai > a.tersedia ? a.rencanaMulai : a.tersedia;
  return addMinutes(mulai, a.durasi);
}

/**
 * Awal jadwal upload Staff Sosmed: (jam tayang - durasi) pada rencana; bila konten baru tersedia setelah itu,
 * jam SLA mulai saat konten tersedia. Mengunggah lebih awal dari ini boleh dan dihitung on-time.
 */
export function unggahMulai(tersedia: Date, rencanaMulai: Date | null): Date {
  return rencanaMulai && rencanaMulai > tersedia ? rencanaMulai : tersedia;
}

/** Batas upload: jam tayang; bila konten baru tersedia setelah (jam tayang - durasi), batas = tersedia + durasi. */
export function unggahBatas(a: { tersedia: Date; jamTayang: Date; durasi: number }): Date {
  const penuh = addMinutes(a.tersedia, a.durasi);
  return penuh > a.jamTayang ? penuh : a.jamTayang;
}

// ---------- estimasi tayang berjalan ----------

export type TahapRow = {
  tahap: TahapKode;
  attempt: number;
  durasi_menit: number;
  rencana_mulai: Date | null;
  rencana_selesai: Date | null;
  tersedia_at: Date | null;
  batas_at: Date | null;
  selesai_at: Date | null;
};

export type ProjectionStage = { tahap: TahapKode; mulai: Date; selesai: Date };

export type Projection = {
  stages: ProjectionStage[];
  selesaiUnggah: Date;
  kelebihanMenit: number;
  melewatiJamTayang: boolean;
};

/**
 * Proyeksi dari kondisi sekarang, dengan asumsi tiap tahap memakai batas penuhnya (perkiraan terburuk).
 * Informasi saja: tidak mengubah jadwal rencana maupun jam tayang.
 */
export function projectTayang(a: {
  now: Date;
  jamTayang: Date;
  status: string;
  attempt: number;
  rows: TahapRow[];
}): Projection | null {
  const { now, jamTayang, status, attempt, rows } = a;
  if (status === 'done' || status === 'cancelled' || status === 'taken_down') return null;

  const latest = (t: TahapKode, att?: number) =>
    [...rows].filter(r => r.tahap === t && (att === undefined || r.attempt === att)).pop();

  const durasiOf = (t: TahapKode) => latest(t)?.durasi_menit ?? 15;
  const stages: ProjectionStage[] = [];
  let cursor: Date;
  let nextApprovalIdx: number; // indeks pada APPROVAL_TAHAP yang belum jalan
  let siklusPertama = attempt <= 1;

  if (status === 'to_do' || status === 'on_progress') {
    const prod = latest('produksi', 1);
    if (!prod || !prod.rencana_selesai) return null;
    const akhir = now > prod.rencana_selesai ? now : prod.rencana_selesai;
    stages.push({
      tahap: 'produksi',
      mulai: prod.rencana_mulai && prod.rencana_mulai < now ? prod.rencana_mulai : now,
      selesai: akhir,
    });
    cursor = akhir;
    nextApprovalIdx = 0;
    siklusPertama = true;
  } else if (status.startsWith('rejected_')) {
    const rev = latest('revisi', attempt) ?? latest('revisi');
    if (!rev || !rev.tersedia_at) return null;
    const batas = rev.batas_at ?? addMinutes(rev.tersedia_at, rev.durasi_menit);
    const akhir = batas > now ? batas : now;
    stages.push({ tahap: 'revisi', mulai: rev.tersedia_at, selesai: akhir });
    cursor = akhir;
    nextApprovalIdx = 0;
    siklusPertama = false;
  } else if (TAHAP_BY_STATUS[status]) {
    const kode = TAHAP_BY_STATUS[status];
    const row = latest(kode, attempt);
    if (!row || !row.tersedia_at) return null;
    const batas = row.batas_at ?? addMinutes(row.tersedia_at, row.durasi_menit);
    const mulai = siklusPertama && row.rencana_mulai && row.rencana_mulai > row.tersedia_at ? row.rencana_mulai : row.tersedia_at;
    const akhir = batas > now ? batas : now;
    stages.push({ tahap: kode, mulai, selesai: akhir });
    cursor = akhir;
    nextApprovalIdx = APPROVAL_TAHAP.indexOf(kode) + 1;
  } else if (status === 'waiting_publish') {
    const up = latest('unggah');
    const tersedia = up?.tersedia_at ?? now;
    const mulai = unggahMulai(tersedia, up?.rencana_mulai ?? null);
    const akhir = addMinutes(mulai, up?.durasi_menit ?? durasiOf('unggah'));
    const selesai = akhir > now ? akhir : now;
    stages.push({ tahap: 'unggah', mulai, selesai });
    const kelebihan = overMinutes(selesai, jamTayang);
    return { stages, selesaiUnggah: selesai, kelebihanMenit: kelebihan, melewatiJamTayang: kelebihan > 0 };
  } else {
    return null; // belum diplot
  }

  for (let i = nextApprovalIdx; i < APPROVAL_TAHAP.length; i++) {
    const kode = APPROVAL_TAHAP[i];
    const rencana = latest(kode, 1)?.rencana_mulai ?? null;
    const mulai = siklusPertama && rencana && rencana > cursor ? rencana : cursor;
    const selesai = addMinutes(mulai, durasiOf(kode));
    stages.push({ tahap: kode, mulai, selesai });
    cursor = selesai;
  }
  const mulaiUnggah = unggahMulai(cursor, addMinutes(jamTayang, -durasiOf('unggah')));
  const selesaiUnggah = addMinutes(mulaiUnggah, durasiOf('unggah'));
  stages.push({ tahap: 'unggah', mulai: mulaiUnggah, selesai: selesaiUnggah });
  const kelebihan = overMinutes(selesaiUnggah, jamTayang);
  return { stages, selesaiUnggah, kelebihanMenit: kelebihan, melewatiJamTayang: kelebihan > 0 };
}

// ---------- Aturan Jam Tayang ----------

/** Tanggal 'YYYY-MM-DD' paling awal yang boleh dipakai: besok menurut tanggal WIB pada `now`. */
export function tanggalTayangMinimal(now: Date): string {
  return wibDateStr(addMinutes(now, 24 * 60));
}

/** Tanggal Tayang harus besok atau lebih. Mengembalikan pesan, atau null bila valid. */
export function cekTanggalTayang(tanggal: string, now: Date): string | null {
  const min = tanggalTayangMinimal(now);
  if (tanggal < min) return `Tanggal tayang minimal besok (${min}). Hari ini dan tanggal yang sudah lewat tidak bisa dipilih.`;
  return null;
}

/** Tanggal Jam Tayang harus besok atau lebih, berapa pun jamnya. */
export function cekJamTayangBesok(jamTayang: Date, now: Date): string | null {
  return cekTanggalTayang(wibDateStr(jamTayang), now);
}

export type JamTayangLain = {
  id: number;
  label: string;
  jamTayang: Date | string | null;
  status: string;
  kategori?: string | null; // 'non_sosmed' diabaikan
};

/**
 * Jam Tayang tidak boleh lebih dekat dari satu Waktu Unggah ke Jam Tayang konten Sosmed aktif lain
 * (menit yang sama ikut ditolak; tepat satu Waktu Unggah diizinkan). Konten cancelled dan Non-Sosmed diabaikan.
 */
export function cekJarakJamTayang(a: { jamTayang: Date; waktuUnggah: number; lainnya: JamTayangLain[] }): string | null {
  for (const k of a.lainnya) {
    if (!k.jamTayang || k.status === 'cancelled' || k.kategori === 'non_sosmed') continue;
    const jarak = Math.abs(diffMinutes(a.jamTayang, new Date(k.jamTayang)));
    if (jarak < a.waktuUnggah) {
      return `Jam tayang bentrok dengan konten ${k.label} (${fmtWib(k.jamTayang)}). Jarak antar jam tayang minimal ${a.waktuUnggah} menit (Waktu Unggah).`;
    }
  }
  return null;
}

// ---------- Kategori Konten (Sosmed / Non-Sosmed) ----------

export type KategoriKonten = 'sosmed' | 'non_sosmed';

export const KATEGORI_LABEL: Record<KategoriKonten, string> = { sosmed: 'Sosmed', non_sosmed: 'Non-Sosmed' };

/** Nilai kosong atau tak dikenal dianggap Sosmed (konten lama). */
export function normKategori(v: unknown): KategoriKonten {
  return v === 'non_sosmed' ? 'non_sosmed' : 'sosmed';
}

export function isNonSosmed(v: unknown): boolean {
  return normKategori(v) === 'non_sosmed';
}

/** Hanya konten Sosmed yang punya SLA: Jam Tayang, plotting, tahap, countdown, notifikasi, dan aksi tayang. */
export function punyaSla(kategori: unknown): boolean {
  return !isNonSosmed(kategori);
}

/** Status awal saat konten dibuat: Non-Sosmed langsung to_do (tanpa Jam Tayang dan plotting). */
export function statusAwalKonten(kategori: unknown): string {
  return isNonSosmed(kategori) ? 'to_do' : 'belum_ada_jam_tayang';
}

/** Status setelah Manager BDSM menyetujui: Non-Sosmed selesai (done), Sosmed menunggu publikasi. */
export function statusSetelahApprovalAkhir(kategori: unknown): string {
  return isNonSosmed(kategori) ? 'done' : 'waiting_publish';
}

/**
 * Validasi tanggal Non-Sosmed: Tanggal Produksi wajib, tidak boleh sebelum hari ini (WIB, waktu simulasi),
 * dan tidak boleh setelah Tanggal Target bila Tanggal Target diisi (sama dengan Tanggal Target boleh).
 * Mengembalikan pesan, atau null bila valid.
 */
export function cekTanggalNonSosmed(a: { tanggalProduksi: string | null | undefined; tanggalTarget?: string | null; now: Date }): string | null {
  if (!a.tanggalProduksi) return 'Tanggal Produksi wajib diisi untuk konten Non-Sosmed.';
  const hariIni = wibDateStr(a.now);
  if (a.tanggalProduksi < hariIni) return `Tanggal Produksi tidak boleh sebelum hari ini (${hariIni}).`;
  if (a.tanggalTarget && a.tanggalProduksi > a.tanggalTarget) return 'Tanggal Produksi tidak boleh setelah Tanggal Target.';
  return null;
}
