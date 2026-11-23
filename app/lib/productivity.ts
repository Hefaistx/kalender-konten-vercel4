import { query } from '@/lib/db';

export type ProdKonten = {
  id: number;
  judul: string;
  jenis_konten_nama: string | null;
  tanggal_tayang: string;
  selesai_at: string | null;
  status: string;
  revisi_hm: number;
  revisi_dm: number;
  revisi_mgr: number;
};

export type ProdRow = {
  pic_id: number;
  nama: string;
  total: number;
  selesai: number;
  todo: number;
  on_progress: number;
  app_hm: number;
  app_dm: number;
  app_mgr: number;
  pending: number;
  revisi: number;
  tanpa_revisi: number;
  rasio_berhasil: number | null;
  rasio_revisi: number | null;
  konten: ProdKonten[];
};

export type ProdFilter = { bulan?: number; tahun?: number; dari?: string; sampai?: string; pic?: number };

const SELESAI = ['done', 'taken_down'];
const TODO = ['to_do'];
// Sedang dikerjakan: produksi, revisi setelah ditolak, dan menunggu upload (sudah lolos approval)
const BERJALAN = ['on_progress', 'rejected_head_multimedia', 'rejected_head_dm', 'rejected_manager_smbd', 'waiting_publish'];

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

/**
 * Rekap pengerjaan per PIC. Konten dihitung per PIC (konten ber-PIC jamak dihitung penuh untuk tiap PIC),
 * periode memakai tanggal tayang, konten Cancelled dikeluarkan.
 */
export async function buildProductivity(f: ProdFilter): Promise<{ rows: ProdRow[]; pics: { id: number; nama: string }[] }> {
  const where: string[] = [`k.workflow_status <> 'cancelled'`];
  const args: unknown[] = [];
  const add = (sql: string, v: unknown) => { args.push(v); where.push(sql.replace('?', `$${args.length}`)); };
  if (f.bulan) add('EXTRACT(MONTH FROM k.tanggal_tayang) = ?', f.bulan);
  if (f.tahun) add('EXTRACT(YEAR FROM k.tanggal_tayang) = ?', f.tahun);
  if (f.dari) add('k.tanggal_tayang >= ?::date', f.dari);
  if (f.sampai) add('k.tanggal_tayang <= ?::date', f.sampai);
  if (f.pic) add('p.id = ?', f.pic);

  const data = await query<Record<string, unknown>>(
    `SELECT p.id AS pic_id, p.nama, k.id, k.judul, j.nama AS jenis_konten_nama, k.tanggal_tayang::text AS tanggal_tayang,
            k.workflow_status AS status,
            (SELECT COUNT(*)::int FROM konten_approvals a WHERE a.konten_id = k.id AND a.action = 'reject' AND a.tipe = 'head_multimedia') AS revisi_hm,
            (SELECT COUNT(*)::int FROM konten_approvals a WHERE a.konten_id = k.id AND a.action = 'reject' AND a.tipe = 'head_dm') AS revisi_dm,
            (SELECT COUNT(*)::int FROM konten_approvals a WHERE a.konten_id = k.id AND a.action = 'reject' AND a.tipe = 'manager_smbd') AS revisi_mgr,
            COALESCE((SELECT MAX(t.selesai_at) FROM konten_tahap t WHERE t.konten_id = k.id AND t.tahap = 'unggah'),
                     (SELECT MAX(u.created_at) FROM konten_uploads u WHERE u.konten_id = k.id)) AS selesai_at
     FROM konten_pic kp
     JOIN master_pic p ON p.id = kp.pic_id
     JOIN konten k ON k.id = kp.konten_id
     LEFT JOIN master_jenis_konten j ON j.id = k.jenis_konten_id
     WHERE ${where.join(' AND ')}
     ORDER BY p.nama, k.tanggal_tayang, k.id`,
    args
  );

  const byPic = new Map<number, ProdRow>();
  for (const r of data) {
    const id = r.pic_id as number;
    let row = byPic.get(id);
    if (!row) {
      row = { pic_id: id, nama: r.nama as string, total: 0, selesai: 0, todo: 0, on_progress: 0, app_hm: 0, app_dm: 0, app_mgr: 0,
        pending: 0, revisi: 0, tanpa_revisi: 0, rasio_berhasil: null, rasio_revisi: null, konten: [] };
      byPic.set(id, row);
    }
    const status = r.status as string;
    const k: ProdKonten = {
      id: r.id as number, judul: r.judul as string, jenis_konten_nama: (r.jenis_konten_nama as string | null) ?? null,
      tanggal_tayang: r.tanggal_tayang as string, selesai_at: r.selesai_at ? new Date(r.selesai_at as string).toISOString() : null,
      status, revisi_hm: r.revisi_hm as number, revisi_dm: r.revisi_dm as number, revisi_mgr: r.revisi_mgr as number,
    };
    const rev = k.revisi_hm + k.revisi_dm + k.revisi_mgr;
    row.konten.push(k);
    row.total++;
    row.revisi += rev;
    if (SELESAI.includes(status)) { row.selesai++; if (rev === 0) row.tanpa_revisi++; }
    else if (TODO.includes(status)) row.todo++;
    else if (BERJALAN.includes(status)) row.on_progress++;
    else if (status === 'pending_head_multimedia') row.app_hm++;
    else if (status === 'pending_head_dm') row.app_dm++;
    else if (status === 'pending_manager_smbd') row.app_mgr++;
  }
  const rows = [...byPic.values()];
  for (const r of rows) {
    r.pending = r.app_hm + r.app_dm + r.app_mgr;
    r.rasio_berhasil = pct(r.tanpa_revisi, r.selesai);
    r.rasio_revisi = pct(r.revisi, r.selesai);
  }

  const pics = await query<{ id: number; nama: string }>(
    `SELECT DISTINCT p.id, p.nama FROM konten_pic kp JOIN master_pic p ON p.id = kp.pic_id ORDER BY p.nama`
  );
  return { rows, pics };
}
