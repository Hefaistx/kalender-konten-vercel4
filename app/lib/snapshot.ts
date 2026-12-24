import { query } from './db';

const TIPE_LOKASI: Record<string, string> = { lokasi: 'Lokasi', segmented: 'Segmented', kota: 'Kota', global: 'Global' };

const tanggal = (d: string | null) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : null;

/** Salinan data konten saat ide ditolak, supaya isinya tetap terbaca setelah direvisi. */
export async function buildSnapshot(kontenId: string): Promise<Record<string, string>> {
  const [k] = await query<Record<string, string | null>>(`
    SELECT k.tanggal_produksi::text AS tanggal_produksi, k.tanggal_tayang::text AS tanggal_tayang,
      k.tipe_lokasi, k.lokasi_kota, k.referensi_konten, k.materi, k.catatan,
      j.nama AS jenis, tc.nama AS konten, a.nama AS akun, mp.nama AS pic,
      (SELECT STRING_AGG(p.nama, ', ' ORDER BY p.nama) FROM konten_platform kp JOIN master_platform p ON p.id = kp.platform_id WHERE kp.konten_id = k.id) AS platform,
      (SELECT STRING_AGG(t.nama, ', ' ORDER BY t.nama) FROM konten_target_insights kt JOIN master_target_insight t ON t.id = kt.target_insight_id WHERE kt.konten_id = k.id) AS target,
      (SELECT STRING_AGG(pr.nama, ', ' ORDER BY pr.nama) FROM konten_properti kr JOIN master_properti pr ON pr.id = kr.properti_id WHERE kr.konten_id = k.id) AS properti
    FROM konten k
    LEFT JOIN master_jenis_konten j ON j.id = k.jenis_konten_id
    LEFT JOIN master_tipe_konten tc ON tc.id = k.tipe_konten_id
    LEFT JOIN master_akun a ON a.id = k.akun_id
    LEFT JOIN master_pic mp ON mp.id = k.pic_id
    WHERE k.id = $1
  `, [kontenId]);

  const rows: Record<string, string | null> = {
    'Jenis Konten': k.jenis,
    'Konten': k.konten,
    'Akun': k.akun,
    'Platform': k.platform,
    'PIC': k.pic,
    'Tanggal Produksi': tanggal(k.tanggal_produksi),
    'Tanggal Tayang': tanggal(k.tanggal_tayang),
    'Tipe Lokasi': TIPE_LOKASI[k.tipe_lokasi ?? ''] ?? k.tipe_lokasi,
    'Lokasi': k.properti || k.lokasi_kota,
    'Target Insight': k.target,
    'Referensi': k.referensi_konten,
    'Materi': k.materi,
    'Catatan': k.catatan,
  };
  return Object.fromEntries(Object.entries(rows).map(([label, v]) => [label, v || '-']));
}
