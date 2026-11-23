import { query, withTransaction } from '@/lib/db';
import {
  JendelaLain,
  TahapKode,
} from '@/lib/sla';
import { TahapDb, getTahapRows, getKontenPics } from '@/lib/sla-db';
import {
  PAUSE_PENDING,
  PAUSE_TAHAP_ROLE,
  SegmenCatat,
  StatusPermintaanPause,
  deadlineSetelahResume,
  peringatanResumeBentrok,
  ringkasPause,
  sisaProduksiSaatDisetujui,
  statusPermintaanPause,
} from '@/lib/pause';

export type PauseRow = {
  id: number;
  konten_id: number;
  attempt: number;
  tahap: string;
  pic_user_id: number;
  pic_nama: string | null;
  alasan: string;
  status: StatusPermintaanPause;
  diajukan_at: Date;
  sisa_menit: number | null;
  disetujui_at: Date | null;
  dilanjutkan_at: Date | null;
  keputusan: { role: string; keputusan: 'approve' | 'reject'; alasan: string | null; approver_nama: string | null; diputuskan_at: Date }[];
};

const toDate = (v: unknown): Date | null => (v ? new Date(v as string) : null);

/** Tahap produksi atau revisi yang sedang berjalan untuk percobaan saat ini. */
export function produksiAktifRow(rows: TahapDb[], attempt: number): TahapDb | undefined {
  return [...rows]
    .reverse()
    .find(r => (r.tahap === 'produksi' || r.tahap === 'revisi') && r.attempt === attempt && r.tersedia_at && !r.selesai_at);
}

export async function getPauseRows(where = 'TRUE', params: unknown[] = []): Promise<PauseRow[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT p.*, u.name AS pic_nama FROM konten_pause p LEFT JOIN users u ON u.id = p.pic_user_id
     WHERE ${where} ORDER BY p.id`,
    params
  );
  if (!rows.length) return [];
  const ids = rows.map(r => r.id as number);
  const keps = await query<Record<string, unknown>>(
    `SELECT t.pause_id, t.role, t.keputusan, t.alasan, t.diputuskan_at, u.name AS approver_nama
     FROM konten_pause_tahap t LEFT JOIN users u ON u.id = t.approver_user_id
     WHERE t.pause_id = ANY($1::int[]) ORDER BY t.id`,
    [ids]
  );
  return rows.map(r => ({
    id: r.id as number,
    konten_id: r.konten_id as number,
    attempt: r.attempt as number,
    tahap: r.tahap as string,
    pic_user_id: r.pic_user_id as number,
    pic_nama: (r.pic_nama as string | null) ?? null,
    alasan: r.alasan as string,
    status: r.status as StatusPermintaanPause,
    diajukan_at: new Date(r.diajukan_at as string),
    sisa_menit: (r.sisa_menit as number | null) ?? null,
    disetujui_at: toDate(r.disetujui_at),
    dilanjutkan_at: toDate(r.dilanjutkan_at),
    keputusan: keps
      .filter(k => k.pause_id === r.id)
      .map(k => ({
        role: k.role as string,
        keputusan: k.keputusan as 'approve' | 'reject',
        alasan: (k.alasan as string | null) ?? null,
        approver_nama: (k.approver_nama as string | null) ?? null,
        diputuskan_at: new Date(k.diputuskan_at as string),
      })),
  }));
}

export async function getPauseOfKonten(kontenId: number): Promise<PauseRow[]> {
  return getPauseRows('p.konten_id = $1', [kontenId]);
}

export function pauseTerbuka(rows: PauseRow[]): PauseRow | undefined {
  return rows.find(r => PAUSE_PENDING.includes(r.status));
}

/** Catat keputusan satu tahap (null bila sudah diputuskan); saat Manager menyetujui, bekukan sisa waktu dan mulai segmen jeda. */
export async function putuskanPause(a: {
  pause: PauseRow;
  role: string;
  userId: number;
  action: 'approve' | 'reject';
  alasan: string | null;
  now: Date;
  produksiRow: TahapDb | undefined;
}): Promise<StatusPermintaanPause | null> {
  const { pause, now } = a;
  const saatIni = pause.status as 'pending_head_multimedia' | 'pending_manager_smbd';
  const baru = statusPermintaanPause(saatIni, a.action);
  const sisa = baru === 'disetujui' ? (a.produksiRow?.batas_at ? sisaProduksiSaatDisetujui(a.produksiRow.batas_at, now) : 0) : null;
  // Satu transaksi: klaim atomik berdasarkan status pending saat ini; submit ganda tidak menulis apa pun.
  return withTransaction(async q => {
    const klaim = await q(
      `UPDATE konten_pause SET status = $1,
              sisa_menit = COALESCE($2::int, sisa_menit), disetujui_at = COALESCE($3::timestamptz, disetujui_at)
       WHERE id = $4 AND status = $5 RETURNING id`,
      [baru, sisa, baru === 'disetujui' ? now.toISOString() : null, pause.id, saatIni]
    );
    if (!klaim.length) return null;
    await q(
      `INSERT INTO konten_pause_tahap (pause_id, role, keputusan, alasan, approver_user_id, diputuskan_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [pause.id, a.role, a.action, a.alasan, a.userId, now.toISOString()]
    );
    if (baru === 'disetujui') {
      await q(
        `INSERT INTO konten_pause_segmen (pause_id, konten_id, pic_user_id, mulai_at) VALUES ($1, $2, $3, $4)`,
        [pause.id, pause.konten_id, pause.pic_user_id, now.toISOString()]
      );
      await q(`UPDATE konten SET sedang_pause = TRUE WHERE id = $1`, [pause.konten_id]);
    }
    return baru;
  });
}

/** Resume: deadline produksi baru = sekarang + sisa waktu. Mengembalikan deadline baru dan peringatan bentrok. */
export async function lanjutkanPause(a: {
  pause: PauseRow;
  kontenId: number;
  now: Date;
}): Promise<{ deadline: Date; warnings: string[] } | null> {
  const { pause, now } = a;
  const rows = await getTahapRows(a.kontenId);
  const aktif = produksiAktifRow(rows, pause.attempt);
  const deadline = deadlineSetelahResume(now, pause.sisa_menit ?? 0);
  // Satu transaksi: klaim atomik (status masih 'disetujui'); resume ganda tidak menulis apa pun.
  const diklaim = await withTransaction(async q => {
    const klaim = await q(
      `UPDATE konten_pause SET status = 'dilanjutkan', dilanjutkan_at = $1 WHERE id = $2 AND status = 'disetujui' RETURNING id`,
      [now.toISOString(), pause.id]
    );
    if (!klaim.length) return false;
    if (aktif) await q(`UPDATE konten_tahap SET batas_at = $1 WHERE id = $2`, [deadline.toISOString(), aktif.id]);
    await q(`UPDATE konten_pause_segmen SET selesai_at = $1 WHERE pause_id = $2 AND selesai_at IS NULL`, [now.toISOString(), pause.id]);
    await q(`UPDATE konten SET sedang_pause = FALSE WHERE id = $1`, [a.kontenId]);
    return true;
  });
  if (!diklaim) return null;

  // Peringatan saja: konten lain milik PIC yang jendela produksinya beririsan.
  const picIds = (await getKontenPics(a.kontenId)).map(p => p.id);
  const lain: JendelaLain[] = [];
  if (picIds.length) {
    const others = await query<Record<string, unknown>>(
      `SELECT DISTINCT k.id, k.judul, tt.tahap, tt.rencana_mulai, tt.rencana_selesai, tt.tersedia_at, tt.batas_at, k.workflow_status
       FROM konten_tahap tt
       JOIN konten k ON k.id = tt.konten_id
       JOIN konten_pic kp ON kp.konten_id = k.id
       WHERE tt.konten_id <> $1 AND kp.pic_id = ANY($2::int[])
         AND tt.selesai_at IS NULL AND tt.tahap IN ('produksi', 'revisi')
         AND k.sedang_pause = FALSE
         AND ((k.workflow_status IN ('on_progress', 'rejected_head_multimedia', 'rejected_head_dm', 'rejected_manager_smbd') AND tt.tersedia_at IS NOT NULL)
              OR (k.workflow_status = 'to_do' AND tt.tahap = 'produksi' AND tt.attempt = 1))`,
      [a.kontenId, picIds]
    );
    for (const r of others) {
      const plotted = r.workflow_status === 'to_do';
      const mulai = toDate(r.tahap === 'revisi' ? r.tersedia_at : r.rencana_mulai ?? r.tersedia_at);
      const selesai = toDate(plotted ? r.rencana_selesai : r.batas_at);
      if (mulai && selesai) lain.push({ judul: String(r.judul), mulai, selesai });
    }
  }
  return { deadline, warnings: peringatanResumeBentrok(now, deadline, lain) };
}

/** Batalkan permintaan yang masih menunggu (dipakai saat konten disubmit sebelum diputuskan). */
export async function batalkanPauseTerbuka(kontenId: number): Promise<void> {
  await query(`UPDATE konten_pause SET status = 'dibatalkan' WHERE konten_id = $1 AND status IN ('pending_head_multimedia', 'pending_manager_smbd')`, [kontenId]);
}

/** Data untuk Monitoring (kolom dibangun di tiket lain): jumlah Pause dan menit jeda per konten dan per PIC. */
export async function getSegmenPause(kontenId?: number): Promise<SegmenCatat[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT konten_id, pic_user_id, mulai_at, selesai_at FROM konten_pause_segmen ${kontenId ? 'WHERE konten_id = $1' : ''}`,
    kontenId ? [kontenId] : []
  );
  return rows.map(r => ({
    kontenId: r.konten_id as number,
    picUserId: r.pic_user_id as number,
    mulai: new Date(r.mulai_at as string),
    selesai: toDate(r.selesai_at),
  }));
}

export async function getRingkasanPause(now: Date, kontenId?: number) {
  return ringkasPause(await getSegmenPause(kontenId), now);
}

export { PAUSE_TAHAP_ROLE };
export type { TahapKode };
