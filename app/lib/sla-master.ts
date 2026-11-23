import { query } from '@/lib/db';
import { getUser } from '@/lib/sla-db';
import { JENIS_NOTIFIKASI_LABEL, JenisNotifikasi } from '@/lib/notif-config';

// Tiga master durasi: Waktu Approval, Bobot Task, Durasi Revisi. Dikelola Head dan Manager BDSM.

export type MasterKind = 'waktu-tahapan' | 'bobot-task' | 'durasi-revisi' | 'waktu-notifikasi';

export const MASTER_KINDS: MasterKind[] = ['waktu-tahapan', 'bobot-task', 'durasi-revisi', 'waktu-notifikasi'];

/** Master dengan baris tetap: hanya bisa diedit, tidak ada tambah atau hapus. */
export const EDIT_ONLY_KINDS: MasterKind[] = ['waktu-notifikasi'];
export const isEditOnly = (kind: MasterKind) => EDIT_ONLY_KINDS.includes(kind);

export const TAHAPAN_OPTIONS: { value: string; label: string }[] = [
  { value: 'head_multimedia', label: 'Head Multimedia' },
  { value: 'head_dm', label: 'Head Digital Marketing' },
  { value: 'manager_smbd', label: 'Manager BDSM' },
  { value: 'unggah', label: 'Unggah Link' },
];

export const MASTER_MANAGER_ROLES = ['head_multimedia', 'head_dm', 'manager_smbd'];

export function isMasterKind(v: string): v is MasterKind {
  return (MASTER_KINDS as string[]).includes(v);
}

export async function authorizeMaster(userId: unknown): Promise<{ ok: true; name: string } | { ok: false; error: string; status: number }> {
  const user = await getUser(userId);
  if (!user) return { ok: false, error: 'User tidak ditemukan', status: 400 };
  if (!MASTER_MANAGER_ROLES.includes(user.role)) {
    return { ok: false, error: 'Hanya Head dan Manager BDSM yang dapat mengelola master ini', status: 403 };
  }
  return { ok: true, name: user.name };
}

export async function listMaster(kind: MasterKind): Promise<unknown[]> {
  if (kind === 'waktu-notifikasi') {
    return query(
      `SELECT id, jenis, menit_sebelum, aktif, updated_by, updated_at FROM master_waktu_notifikasi
       ORDER BY CASE jenis WHEN 'produksi' THEN 1 WHEN 'approval' THEN 2 ELSE 3 END`
    );
  }
  if (kind === 'waktu-tahapan') {
    return query(
      `SELECT id, tahapan, durasi_menit, updated_by, updated_at FROM master_waktu_tahapan
       ORDER BY CASE tahapan WHEN 'head_multimedia' THEN 1 WHEN 'head_dm' THEN 2 WHEN 'manager_smbd' THEN 3 ELSE 4 END`
    );
  }
  if (kind === 'bobot-task') {
    return query(
      `SELECT b.id, b.bobot, b.jenis_konten_id, j.nama AS jenis_konten_nama, b.durasi_menit,
              b.created_by, b.created_at, b.updated_by, b.updated_at
       FROM master_bobot_task b JOIN master_jenis_konten j ON j.id = b.jenis_konten_id
       ORDER BY j.nama, b.bobot DESC`
    );
  }
  return query(
    `SELECT r.id, r.tingkat, r.jenis_konten_id, j.nama AS jenis_konten_nama, r.durasi_menit,
            r.created_by, r.created_at, r.updated_by, r.updated_at
     FROM master_durasi_revisi r JOIN master_jenis_konten j ON j.id = r.jenis_konten_id
     ORDER BY j.nama, r.durasi_menit, r.tingkat`
  );
}

export async function getMaster(kind: MasterKind, id: number): Promise<unknown | null> {
  const all = (await listMaster(kind)) as { id: number }[];
  return all.find(r => r.id === id) ?? null;
}

type Body = Record<string, unknown>;

function durasiOf(body: Body): number | string {
  const n = Number(body.durasi_menit);
  if (!Number.isInteger(n) || n <= 0) return 'Durasi (menit) wajib berupa bilangan bulat positif';
  return n;
}

// ---------- riwayat perubahan ----------

export const TINGKAT_REVISI = ['Minor', 'Major'];

export type Perubahan = { field: string; dari: string | null; ke: string | null };
export type Riwayat = { id: number; aksi: 'dibuat' | 'diubah' | 'dihapus'; perubahan: Perubahan[]; oleh: string | null; waktu: string };

type MasterRowLite = { tahapan?: string; bobot?: string; tingkat?: string; jenis_konten_nama?: string; durasi_menit: number; jenis?: string; menit_sebelum?: number; aktif?: boolean };

/** Nilai yang ditampilkan pada riwayat, per jenis master. */
function tampilan(kind: MasterKind, r: MasterRowLite): Record<string, string> {
  if (kind === 'waktu-notifikasi') {
    return {
      Pengingat: JENIS_NOTIFIKASI_LABEL[r.jenis as JenisNotifikasi] ?? r.jenis ?? '-',
      'Menit sebelum batas': `${r.menit_sebelum} menit`,
      Status: r.aktif ? 'Aktif' : 'Nonaktif',
    };
  }
  const durasi = `${r.durasi_menit} menit`;
  const cap = (v?: string) => (v ? v.charAt(0).toUpperCase() + v.slice(1) : '-');
  if (kind === 'waktu-tahapan') {
    return { 'Tahap Approval': TAHAPAN_OPTIONS.find(o => o.value === r.tahapan)?.label ?? r.tahapan ?? '-', Durasi: durasi };
  }
  if (kind === 'bobot-task') return { 'Jenis Konten': r.jenis_konten_nama ?? '-', Bobot: cap(r.bobot), Durasi: durasi };
  return { 'Jenis Konten': r.jenis_konten_nama ?? '-', 'Tingkat Revisi': r.tingkat ?? '-', Durasi: durasi };
}

/** Tabel riwayat dibuat oleh migrasi (/api/migrate-sla). Selama belum ada, riwayat belum aktif dan simpan master tetap jalan. */
export const tabelRiwayatBelumAda = (err: unknown) => /master_sla_riwayat.*does not exist/i.test(err instanceof Error ? err.message : String(err));

async function catat(kind: MasterKind, recordId: number, aksi: Riwayat['aksi'], perubahan: Perubahan[], oleh: string): Promise<void> {
  try {
    await query(
      `INSERT INTO master_sla_riwayat (kind, record_id, aksi, perubahan, oleh) VALUES ($1, $2, $3, $4::jsonb, $5)`,
      [kind, recordId, aksi, JSON.stringify(perubahan), oleh]
    );
  } catch (err) {
    if (!tabelRiwayatBelumAda(err)) throw err;
  }
}

export async function listRiwayat(kind: MasterKind, id: number): Promise<Riwayat[]> {
  return query<Riwayat>(
    `SELECT id, aksi, perubahan, oleh, waktu FROM master_sla_riwayat WHERE kind = $1 AND record_id = $2 ORDER BY waktu DESC, id DESC`,
    [kind, id]
  );
}

/** Simpan master lalu catat riwayatnya: dibuat (nilai awal) atau diubah (hanya field yang berbeda, dari lalu ke). */
export async function saveMaster(kind: MasterKind, body: Body, actor: string, id?: number): Promise<{ error: string } | { row: unknown }> {
  const sebelum = id ? ((await getMaster(kind, id)) as MasterRowLite | null) : null;
  const hasil = await simpan(kind, body, actor, id);
  if ('error' in hasil) return hasil;
  const baruId = (hasil.row as { id: number }).id;
  const sesudah = (await getMaster(kind, baruId)) as MasterRowLite | null;
  if (sesudah) {
    const ke = tampilan(kind, sesudah);
    if (!sebelum) {
      await catat(kind, baruId, 'dibuat', Object.entries(ke).map(([field, v]) => ({ field, dari: null, ke: v })), actor);
    } else {
      const dari = tampilan(kind, sebelum);
      const beda = Object.keys(ke).filter(f => dari[f] !== ke[f]).map(f => ({ field: f, dari: dari[f], ke: ke[f] }));
      if (beda.length) await catat(kind, baruId, 'diubah', beda, actor);
    }
  }
  return hasil;
}

/** Validasi + simpan. Mengembalikan pesan error (string) atau baris hasil. */
async function simpan(kind: MasterKind, body: Body, actor: string, id?: number): Promise<{ error: string } | { row: unknown }> {
  if (kind === 'waktu-notifikasi') {
    if (!id) return { error: 'Pengingat bersifat tetap dan tidak bisa ditambah' };
    const raw = typeof body.menit_sebelum === 'string' ? body.menit_sebelum.trim() : body.menit_sebelum;
    const menit = raw === '' || raw === null || raw === undefined ? NaN : Number(raw);
    if (!Number.isInteger(menit) || menit <= 0) return { error: 'Menit sebelum batas wajib diisi bilangan bulat lebih dari 0' };
    if (typeof body.aktif !== 'boolean') return { error: 'Status aktif wajib dipilih' };
    const rows = await query(
      `UPDATE master_waktu_notifikasi SET menit_sebelum = $1, aktif = $2, updated_by = $3, updated_at = NOW() WHERE id = $4 RETURNING *`,
      [menit, body.aktif, actor, id]
    );
    if (!rows.length) return { error: 'Data tidak ditemukan' };
    return { row: rows[0] };
  }
  const durasi = durasiOf(body);
  if (typeof durasi === 'string') return { error: durasi };

  try {
    if (kind === 'waktu-tahapan') {
      const tahapan = String(body.tahapan ?? '');
      if (!TAHAPAN_OPTIONS.some(o => o.value === tahapan)) return { error: 'Tahap Approval tidak valid' };
      const rows = id
        ? await query(
            `UPDATE master_waktu_tahapan SET tahapan = $1, durasi_menit = $2, updated_by = $3, updated_at = NOW()
             WHERE id = $4 RETURNING *`,
            [tahapan, durasi, actor, id]
          )
        : await query(
            `INSERT INTO master_waktu_tahapan (tahapan, durasi_menit, updated_by) VALUES ($1, $2, $3) RETURNING *`,
            [tahapan, durasi, actor]
          );
      if (!rows.length) return { error: 'Data tidak ditemukan' };
      return { row: rows[0] };
    }

    const jenisId = Number(body.jenis_konten_id);
    if (!Number.isInteger(jenisId)) return { error: 'Jenis konten wajib dipilih' };

    if (kind === 'bobot-task') {
      const bobot = String(body.bobot ?? '');
      if (bobot !== 'major' && bobot !== 'minor') return { error: 'Bobot harus Major atau Minor' };
      const rows = id
        ? await query(
            `UPDATE master_bobot_task SET bobot = $1, jenis_konten_id = $2, durasi_menit = $3, updated_by = $4, updated_at = NOW()
             WHERE id = $5 RETURNING *`,
            [bobot, jenisId, durasi, actor, id]
          )
        : await query(
            `INSERT INTO master_bobot_task (bobot, jenis_konten_id, durasi_menit, created_by, updated_by)
             VALUES ($1, $2, $3, $4, $4) RETURNING *`,
            [bobot, jenisId, durasi, actor]
          );
      if (!rows.length) return { error: 'Data tidak ditemukan' };
      return { row: rows[0] };
    }

    const tingkat = TINGKAT_REVISI.find(t => t.toLowerCase() === String(body.tingkat ?? '').trim().toLowerCase());
    if (!tingkat) return { error: 'Tingkat revisi harus Minor atau Major' };
    const rows = id
      ? await query(
          `UPDATE master_durasi_revisi SET tingkat = $1, jenis_konten_id = $2, durasi_menit = $3, updated_by = $4, updated_at = NOW()
           WHERE id = $5 RETURNING *`,
          [tingkat, jenisId, durasi, actor, id]
        )
      : await query(
          `INSERT INTO master_durasi_revisi (tingkat, jenis_konten_id, durasi_menit, created_by, updated_by)
           VALUES ($1, $2, $3, $4, $4) RETURNING *`,
          [tingkat, jenisId, durasi, actor]
        );
    if (!rows.length) return { error: 'Data tidak ditemukan' };
    return { row: rows[0] };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/duplicate key|unique/i.test(msg)) return { error: 'Data dengan kombinasi tersebut sudah ada' };
    throw err;
  }
}

export async function deleteMaster(kind: MasterKind, id: number, actor: string): Promise<boolean> {
  if (isEditOnly(kind)) return false;
  const table = kind === 'waktu-tahapan' ? 'master_waktu_tahapan' : kind === 'bobot-task' ? 'master_bobot_task' : 'master_durasi_revisi';
  const sebelum = (await getMaster(kind, id)) as MasterRowLite | null;
  const rows = await query(`DELETE FROM ${table} WHERE id = $1 RETURNING id`, [id]);
  if (rows.length && sebelum) {
    await catat(kind, id, 'dihapus', Object.entries(tampilan(kind, sebelum)).map(([field, v]) => ({ field, dari: v, ke: null })), actor);
  }
  return rows.length > 0;
}
