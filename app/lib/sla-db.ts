import { query } from '@/lib/db';
import { formatKontenKode } from '@/lib/pic-utils';
import {
  JamTayangLain,
  APPROVAL_TAHAP,
  Durasi,
  PlanTahap,
  JendelaLain,
  TahapKode,
  TahapRow,
  addMinutes,
  approvalBatas,
  approvalBentrokWarnings,
  picBentrokErrors,
  statusSla,
  unggahBatas,
} from '@/lib/sla';

// ---------- user & konten ----------

export type UserRow = { id: number; name: string; role: string };

export async function getUser(id: unknown): Promise<UserRow | null> {
  const n = Number(id);
  if (!Number.isInteger(n)) return null;
  const rows = await query<UserRow>(`SELECT id, name, role FROM users WHERE id = $1`, [n]);
  return rows[0] ?? null;
}

export type KontenSla = {
  id: number;
  judul: string;
  workflow_status: string;
  jenis_konten_id: number | null;
  jam_tayang: Date | null;
  tanggal_produksi: string | null; // 'YYYY-MM-DD'
  jam_manager: Date | null;
  bobot_id: number | null;
  plotted_at: Date | null;
  mulai_at: Date | null;
  current_attempt: number;
  perlu_plot_ulang: boolean;
  kategori: string;
};

export async function getKonten(id: unknown): Promise<KontenSla | null> {
  const n = Number(id);
  if (!Number.isInteger(n)) return null;
  const rows = await query<KontenSla>(
    `SELECT id, judul, workflow_status, jenis_konten_id, jam_tayang, tanggal_produksi::text AS tanggal_produksi,
            jam_manager, bobot_id, plotted_at, mulai_at, current_attempt, perlu_plot_ulang, kategori
     FROM konten WHERE id = $1`,
    [n]
  );
  return rows[0] ?? null;
}

export async function getKontenPics(kontenId: number): Promise<{ id: number; nama: string }[]> {
  return query<{ id: number; nama: string }>(
    `SELECT p.id, p.nama FROM konten_pic kp JOIN master_pic p ON p.id = kp.pic_id
     WHERE kp.konten_id = $1 ORDER BY p.nama`,
    [kontenId]
  );
}

/**
 * PIC yang boleh dipilih saat plotting: staff multimedia yang terdaftar untuk jenis konten itu di Master Jenis Konten.
 * Tanpa jenis konten (data lama), semua staff multimedia.
 */
export async function getPicOptions(jenisKontenId?: number | null): Promise<{ id: number; nama: string }[]> {
  return query<{ id: number; nama: string }>(
    `SELECT p.id, p.nama FROM master_pic p
     JOIN users u ON u.name = p.nama AND u.role = 'tim_multimedia'
     WHERE $1::int IS NULL OR EXISTS (
       SELECT 1 FROM master_jenis_konten_pic jp WHERE jp.pic_id = p.id AND jp.jenis_konten_id = $1::int
     )
     ORDER BY p.nama`,
    [jenisKontenId ?? null]
  );
}

export async function isPicOfKonten(kontenId: number, userName: string): Promise<boolean> {
  const pics = await getKontenPics(kontenId);
  return pics.some(p => p.nama === userName);
}

// ---------- master durasi ----------

export type WaktuTahapan = { head_multimedia: number; head_dm: number; manager_smbd: number; unggah: number };

export async function getWaktuTahapan(): Promise<WaktuTahapan> {
  const rows = await query<{ tahapan: string; durasi_menit: number }>(
    `SELECT tahapan, durasi_menit FROM master_waktu_tahapan`
  );
  const m = Object.fromEntries(rows.map(r => [r.tahapan, r.durasi_menit]));
  return {
    head_multimedia: m.head_multimedia ?? 15,
    head_dm: m.head_dm ?? 15,
    manager_smbd: m.manager_smbd ?? 15,
    unggah: m.unggah ?? 15,
  };
}

/** Konten lain yang punya Jam Tayang, untuk pengecekan jarak antar Jam Tayang. */
export async function getJamTayangLain(exceptId: number): Promise<JamTayangLain[]> {
  const rows = await query<{ id: number; jam_tayang: Date; workflow_status: string; judul: string; materi: string | null; jenis: string | null; tgl: string }>(
    `SELECT k.id, k.jam_tayang, k.workflow_status, k.judul, k.materi, j.nama AS jenis, k.tanggal_tayang::text AS tgl
     FROM konten k LEFT JOIN master_jenis_konten j ON j.id = k.jenis_konten_id
     WHERE k.jam_tayang IS NOT NULL AND k.id <> $1`,
    [exceptId]
  );
  return rows.map(r => ({
    id: r.id,
    label: `${formatKontenKode({ id: r.id, jenis_konten_nama: r.jenis, tanggal_tayang: r.tgl })} "${r.materi || r.judul}"`,
    jamTayang: r.jam_tayang,
    status: r.workflow_status,
  }));
}

export function buildDurasi(produksi: number, w: WaktuTahapan): Durasi {
  return { produksi, ...w };
}

// ---------- baris tahap ----------

export type TahapDb = TahapRow & {
  id: number;
  konten_id: number;
  tingkat_revisi: string | null;
  mulai_at: Date | null;
  hasil: string | null;
  over_menit: number | null;
  keputusan: string | null;
  actor_user_id: number | null;
};

const toDate = (v: unknown): Date | null => (v ? new Date(v as string) : null);

export async function getTahapRows(kontenId: number): Promise<TahapDb[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT * FROM konten_tahap WHERE konten_id = $1 ORDER BY id`,
    [kontenId]
  );
  return rows.map(r => ({
    id: r.id as number,
    konten_id: r.konten_id as number,
    tahap: r.tahap as TahapKode,
    attempt: r.attempt as number,
    durasi_menit: r.durasi_menit as number,
    tingkat_revisi: (r.tingkat_revisi as string | null) ?? null,
    rencana_mulai: toDate(r.rencana_mulai),
    rencana_selesai: toDate(r.rencana_selesai),
    tersedia_at: toDate(r.tersedia_at),
    mulai_at: toDate(r.mulai_at),
    selesai_at: toDate(r.selesai_at),
    batas_at: toDate(r.batas_at),
    hasil: (r.hasil as string | null) ?? null,
    over_menit: (r.over_menit as number | null) ?? null,
    keputusan: (r.keputusan as string | null) ?? null,
    actor_user_id: (r.actor_user_id as number | null) ?? null,
  }));
}

/** Ganti rencana (siklus 1) dengan rencana baru; dipakai saat plotting. */
export async function replacePlan(kontenId: number, plan: PlanTahap[], now: Date): Promise<void> {
  await query(`DELETE FROM konten_tahap WHERE konten_id = $1`, [kontenId]);
  for (const t of plan) {
    const tersedia = t.tahap === 'produksi' ? now : null;
    const batas = t.tahap === 'produksi' ? t.selesai : null;
    await query(
      `INSERT INTO konten_tahap
         (konten_id, attempt, tahap, durasi_menit, rencana_mulai, rencana_selesai, tersedia_at, batas_at)
       VALUES ($1, 1, $2, $3, $4, $5, $6, $7)`,
      [kontenId, t.tahap, t.durasi, t.mulai.toISOString(), t.selesai.toISOString(), tersedia && tersedia.toISOString(), batas && batas.toISOString()]
    );
  }
}

/** Tandai sebuah tahap tersedia untuk pelaku berikutnya dan hitung batas SLA-nya. */
export async function makeAvailable(
  kontenId: number,
  tahap: TahapKode,
  attempt: number,
  now: Date,
  jamTayang: Date | null
): Promise<void> {
  const rows = await getTahapRows(kontenId);
  const first = rows.find(r => r.tahap === tahap && r.attempt === 1);
  const existing =
    tahap === 'unggah' ? rows.find(r => r.tahap === 'unggah') : rows.find(r => r.tahap === tahap && r.attempt === attempt);
  const durasi = first?.durasi_menit ?? (await getWaktuTahapan())[tahap as keyof WaktuTahapan] ?? 15;

  const batas =
    tahap === 'unggah'
      ? unggahBatas({ tersedia: now, jamTayang: jamTayang ?? now, durasi })
      : approvalBatas({
          tersedia: now,
          rencanaMulai: attempt === 1 ? first?.rencana_mulai ?? null : null,
          durasi,
          siklusPertama: attempt === 1,
        });

  if (existing) {
    await query(`UPDATE konten_tahap SET tersedia_at = $1, batas_at = $2 WHERE id = $3`, [
      now.toISOString(),
      batas.toISOString(),
      existing.id,
    ]);
  } else {
    await query(
      `INSERT INTO konten_tahap (konten_id, attempt, tahap, durasi_menit, tersedia_at, batas_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [kontenId, attempt, tahap, durasi, now.toISOString(), batas.toISOString()]
    );
  }
}

/** Selesaikan sebuah tahap: catat waktu, hasil on-time/over, dan pelakunya. */
export async function closeTahap(
  row: TahapDb,
  now: Date,
  opts: { keputusan?: 'approve' | 'reject' | null; actorUserId?: number | null } = {}
): Promise<void> {
  const batas = row.batas_at;
  const { hasil, overMenit: over } = statusSla(now, batas);
  await query(
    `UPDATE konten_tahap
     SET selesai_at = $1, hasil = $2, over_menit = $3, keputusan = $4, actor_user_id = $5,
         mulai_at = COALESCE(mulai_at, tersedia_at)
     WHERE id = $6`,
    [now.toISOString(), hasil, over, opts.keputusan ?? null, opts.actorUserId ?? null, row.id]
  );
}

export function aktifRow(rows: TahapDb[], tahap: TahapKode, attempt: number): TahapDb | undefined {
  return [...rows].reverse().find(r => r.tahap === tahap && r.attempt === attempt && !r.selesai_at);
}

export function nextApproval(tahap: TahapKode): TahapKode | null {
  const i = APPROVAL_TAHAP.indexOf(tahap);
  return i >= 0 && i < APPROVAL_TAHAP.length - 1 ? APPROVAL_TAHAP[i + 1] : null;
}

// ---------- bentrok jadwal (PIC: blokir, approval: peringatan) ----------

export async function findPlottingConflicts(
  kontenId: number,
  picIds: number[],
  plan: PlanTahap[]
): Promise<{ errors: string[]; warnings: string[] }> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const prod = plan.find(t => t.tahap === 'produksi');

  if (prod && picIds.length) {
    const rows = await query<Record<string, unknown>>(
      `SELECT k.judul, p.nama AS pic_nama, tt.tahap, tt.rencana_mulai, tt.rencana_selesai, tt.tersedia_at, tt.batas_at
       FROM konten_tahap tt
       JOIN konten k ON k.id = tt.konten_id
       JOIN konten_pic kp ON kp.konten_id = k.id
       JOIN master_pic p ON p.id = kp.pic_id
       WHERE tt.konten_id <> $1 AND kp.pic_id = ANY($2::int[])
         AND tt.selesai_at IS NULL AND tt.tahap IN ('produksi', 'revisi')
         AND k.workflow_status NOT IN ('done', 'cancelled', 'taken_down', 'waiting_publish')`,
      [kontenId, picIds]
    );
    const lain: JendelaLain[] = [];
    for (const r of rows) {
      const mulai = toDate(r.tahap === 'revisi' ? r.tersedia_at : r.rencana_mulai);
      const selesai = toDate(r.tahap === 'revisi' ? r.batas_at : r.rencana_selesai);
      if (mulai && selesai) {
        lain.push({ judul: String(r.judul), picNama: String(r.pic_nama), jenis: r.tahap === 'revisi' ? 'revisi' : 'produksi', mulai, selesai });
      }
    }
    errors.push(...picBentrokErrors(prod, lain));
  }

  for (const t of plan.filter(p => (APPROVAL_TAHAP as string[]).includes(p.tahap))) {
    const rows = await query<Record<string, unknown>>(
      `SELECT k.judul, tt.rencana_mulai, tt.rencana_selesai, tt.tersedia_at, tt.batas_at
       FROM konten_tahap tt JOIN konten k ON k.id = tt.konten_id
       WHERE tt.konten_id <> $1 AND tt.tahap = $2 AND tt.selesai_at IS NULL
         AND k.workflow_status NOT IN ('done', 'cancelled', 'taken_down', 'waiting_publish')`,
      [kontenId, t.tahap]
    );
    const lain: JendelaLain[] = [];
    for (const r of rows) {
      const mulai = toDate(r.rencana_mulai) ?? toDate(r.tersedia_at);
      const selesai = toDate(r.rencana_selesai) ?? toDate(r.batas_at);
      if (mulai && selesai) lain.push({ judul: String(r.judul), mulai, selesai });
    }
    warnings.push(...approvalBentrokWarnings(t, lain));
  }
  return { errors, warnings };
}

/** Semua bentrok sebagai peringatan (dipakai saat Jam Tayang berubah dan plotting yang ada tidak diubah). */
export async function findCollisions(kontenId: number, picIds: number[], plan: PlanTahap[]): Promise<string[]> {
  const c = await findPlottingConflicts(kontenId, picIds, plan);
  return [...c.errors, ...c.warnings];
}

export { addMinutes };
