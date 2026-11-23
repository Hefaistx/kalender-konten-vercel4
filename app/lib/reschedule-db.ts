import { query, withTransaction, type TxQuery } from '@/lib/db';
import { computePlan, addMinutes, wibDateStr, wibHHmm } from '@/lib/sla';
import {
  KontenSla,
  findPlottingConflicts,
  getJamTayangLain,
  getKonten,
  getKontenPics,
  getTahapRows,
  getWaktuTahapan,
} from '@/lib/sla-db';
import {
  KontenReschedule,
  keputusanReplan,
  tukarJamTayang,
  validasiTukarJamTayang,
  kontenBolehReschedule,
  type StatusReschedule,
} from '@/lib/reschedule';

export type RescheduleRow = {
  id: number;
  konten_a_id: number;
  konten_b_id: number;
  requester_user_id: number;
  requester_role: string;
  requester_nama: string | null;
  alasan: string;
  status: StatusReschedule;
  jam_a_lama: Date;
  jam_b_lama: Date;
  diajukan_at: Date;
  approver_nama: string | null;
  alasan_keputusan: string | null;
  diputuskan_at: Date | null;
};

const toDate = (v: unknown): Date | null => (v ? new Date(v as string) : null);

export async function getRescheduleRows(where = 'TRUE', params: unknown[] = []): Promise<RescheduleRow[]> {
  const rows = await query<Record<string, unknown>>(
    `SELECT r.*, u.name AS requester_nama, ap.name AS approver_nama
     FROM konten_reschedule r
     LEFT JOIN users u ON u.id = r.requester_user_id
     LEFT JOIN users ap ON ap.id = r.approver_user_id
     WHERE ${where} ORDER BY r.id`,
    params
  );
  return rows.map(r => ({
    id: r.id as number,
    konten_a_id: r.konten_a_id as number,
    konten_b_id: r.konten_b_id as number,
    requester_user_id: r.requester_user_id as number,
    requester_role: r.requester_role as string,
    requester_nama: (r.requester_nama as string | null) ?? null,
    alasan: r.alasan as string,
    status: r.status as StatusReschedule,
    jam_a_lama: new Date(r.jam_a_lama as string),
    jam_b_lama: new Date(r.jam_b_lama as string),
    diajukan_at: new Date(r.diajukan_at as string),
    approver_nama: (r.approver_nama as string | null) ?? null,
    alasan_keputusan: (r.alasan_keputusan as string | null) ?? null,
    diputuskan_at: toDate(r.diputuskan_at),
  }));
}

/** Permintaan Reschedule yang masih menunggu untuk konten ini (sebagai A atau B); undefined bila tidak ada. */
export async function getRescheduleTerbuka(kontenId: number): Promise<RescheduleRow | undefined> {
  const rows = await getRescheduleRows(`r.status = 'menunggu' AND (r.konten_a_id = $1 OR r.konten_b_id = $1)`, [kontenId]);
  return rows[0];
}

/** True bila konten terkunci karena Reschedule pending. Tabel yang belum dimigrasi dianggap tidak ada kunci. */
export async function kontenTerkunciReschedule(kontenId: number): Promise<boolean> {
  try {
    return !!(await getRescheduleTerbuka(kontenId));
  } catch (err) {
    if (/konten_reschedule.*does not exist/i.test(err instanceof Error ? err.message : String(err))) return false;
    throw err;
  }
}

export function keKontenReschedule(k: KontenSla): KontenReschedule {
  return { id: k.id, judul: k.judul, kategori: k.kategori, status: k.workflow_status, jamTayang: k.jam_tayang, mulaiAt: k.mulai_at };
}

type RencanaReplan = { putusan: 'pertahankan' | 'plot_ulang' | 'belum_diplot'; tulis: (q: TxQuery) => Promise<void> };

/**
 * Hitung ulang satu konten setelah Jam Tayang berubah (hanya membaca); plot tidak valid kembali ke plotting.
 * Penulisan dikembalikan sebagai `tulis` agar bisa dijalankan dalam transaksi.
 * Konten to_do belum punya tahap aktif, jadi batas_at/tersedia_at unggah belum terisi (diisi saat tahap aktif
 * dari Jam Tayang terbaru); yang diperbarui di sini adalah rencana_mulai/rencana_selesai unggah.
 */
async function rencanakanReplan(konten: KontenSla, jamTayang: Date, now: Date): Promise<RencanaReplan> {
  if (konten.workflow_status !== 'to_do') return { putusan: 'belum_diplot', tulis: async () => {} };
  const rows = await getTahapRows(konten.id);
  const durasiOf = (t: string) => rows.find(r => r.tahap === t && r.attempt === 1)?.durasi_menit ?? 15;
  const hasil = computePlan({
    tanggalProduksi: konten.tanggal_produksi ?? wibDateStr(now),
    jamManager: konten.jam_manager ? wibHHmm(konten.jam_manager) : '00:00',
    jamTayang,
    durasi: {
      produksi: durasiOf('produksi'),
      head_multimedia: durasiOf('head_multimedia'),
      head_dm: durasiOf('head_dm'),
      manager_smbd: durasiOf('manager_smbd'),
      unggah: durasiOf('unggah'),
    },
    now,
  });
  const pics = await getKontenPics(konten.id);
  const konflik = hasil.tahap.length ? await findPlottingConflicts(konten.id, pics.map(p => p.id), hasil.tahap) : { errors: [], warnings: [] };
  const putusan = keputusanReplan({ status: konten.workflow_status, planErrors: hasil.errors, picErrors: konflik.errors });
  if (putusan === 'plot_ulang') {
    return {
      putusan,
      tulis: async q => {
        await q(`DELETE FROM konten_tahap WHERE konten_id = $1`, [konten.id]);
        await q(
          `UPDATE konten SET workflow_status = 'menunggu_plotting', perlu_plot_ulang = TRUE, plotted_at = NULL,
                  plotting_warnings = '[]'::jsonb WHERE id = $1`,
          [konten.id]
        );
      },
    };
  }
  return {
    putusan,
    tulis: async q => {
      await q(
        `UPDATE konten_tahap SET rencana_mulai = $1, rencana_selesai = $2 WHERE konten_id = $3 AND tahap = 'unggah' AND attempt = 1`,
        [addMinutes(jamTayang, -durasiOf('unggah')).toISOString(), jamTayang.toISOString(), konten.id]
      );
      await q(`UPDATE konten SET plotting_warnings = $1::jsonb, perlu_plot_ulang = FALSE WHERE id = $2`, [
        JSON.stringify([...hasil.warnings, ...konflik.warnings]),
        konten.id,
      ]);
    },
  };
}

/** Setujui: validasi ulang, tukar Jam Tayang, lalu re-plan kedua konten. Mengembalikan pesan galat bila ditolak. */
export async function setujuiReschedule(a: {
  reschedule: RescheduleRow;
  userId: number;
  alasan: string | null;
  now: Date;
}): Promise<{ error: string } | { hasil: Record<string, string> }> {
  const { reschedule: r, now } = a;
  const [ka, kb] = await Promise.all([getKonten(r.konten_a_id), getKonten(r.konten_b_id)]);
  if (!ka || !kb) return { error: 'Salah satu konten tidak ditemukan' };
  const A = keKontenReschedule(ka);
  const B = keKontenReschedule(kb);
  const tidakLayak = kontenBolehReschedule(A) ?? kontenBolehReschedule(B);
  if (tidakLayak) return { error: `Reschedule tidak bisa disetujui: ${tidakLayak}` };
  const salah = validasiTukarJamTayang({
    a: A, b: B, now, waktuUnggah: (await getWaktuTahapan()).unggah, lainnya: await getJamTayangLain(ka.id),
  });
  if (salah) return { error: `Reschedule tidak bisa disetujui: ${salah}` };

  const x = tukarJamTayang(A, B);
  const rencanaA = await rencanakanReplan(ka, x.a.jamTayang, now);
  const rencanaB = await rencanakanReplan(kb, x.b.jamTayang, now);
  const hasil = { [ka.id]: rencanaA.putusan, [kb.id]: rencanaB.putusan };

  // Satu transaksi: klaim atomik dulu (hanya satu approve yang menang), lalu tukar, replan, dan catat status.
  const diklaim = await withTransaction(async q => {
    const klaim = await q(
      `UPDATE konten_reschedule SET status = 'disetujui', approver_user_id = $1, alasan_keputusan = $2, diputuskan_at = $3, hasil = $4::jsonb
       WHERE id = $5 AND status = 'menunggu' RETURNING id`,
      [a.userId, a.alasan, now.toISOString(), JSON.stringify(hasil), r.id]
    );
    if (!klaim.length) return false;
    await q(`UPDATE konten SET jam_tayang = $1, tanggal_tayang = $2 WHERE id = $3`, [x.a.jamTayang.toISOString(), x.a.tanggalTayang, ka.id]);
    await q(`UPDATE konten SET jam_tayang = $1, tanggal_tayang = $2 WHERE id = $3`, [x.b.jamTayang.toISOString(), x.b.tanggalTayang, kb.id]);
    await rencanaA.tulis(q);
    await rencanaB.tulis(q);
    return true;
  });
  if (!diklaim) return { error: 'Permintaan Reschedule ini sudah diputuskan' };
  return { hasil };
}

/** Tolak; false bila permintaan sudah diputuskan (tidak ada yang ditulis). */
export async function tolakReschedule(a: { reschedule: RescheduleRow; userId: number; alasan: string | null; now: Date }): Promise<boolean> {
  const rows = await query(
    `UPDATE konten_reschedule SET status = 'ditolak', approver_user_id = $1, alasan_keputusan = $2, diputuskan_at = $3
     WHERE id = $4 AND status = 'menunggu' RETURNING id`,
    [a.userId, a.alasan, a.now.toISOString(), a.reschedule.id]
  );
  return rows.length > 0;
}
