import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { simNow } from '@/lib/sim-clock';
import { addMinutes, cekJamTayangBesok, punyaSla, cekJarakJamTayang, computePlan, toWib, wibDateStr, wibHHmm } from '@/lib/sla';
import { alasanTerkunciReschedule } from '@/lib/reschedule';
import { kontenTerkunciReschedule } from '@/lib/reschedule-db';
import { findCollisions, getJamTayangLain, getKonten, getKontenPics, getTahapRows, getUser, getWaktuTahapan } from '@/lib/sla-db';

// Selama produksi belum dimulai, jam tayang boleh diset atau diubah.
const BISA_DISET = ['belum_ada_jam_tayang', 'menunggu_plotting', 'to_do'];

// Head Digital Marketing: set tanggal dan jam tayang.
// Bila konten sudah diplot, jadwal dihitung ulang: valid -> tetap; tidak valid -> "perlu plot ulang".
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user_id, tanggal, jam } = await req.json();

    const user = await getUser(user_id);
    if (!user) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 400 });
    if (user.role !== 'head_dm') {
      return NextResponse.json({ error: 'Jam tayang hanya bisa diset Head Digital Marketing' }, { status: 403 });
    }
    const konten = await getKonten(id);
    if (!konten) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });
    if (!punyaSla(konten.kategori)) return NextResponse.json({ error: 'Konten Non-Sosmed tidak memakai Jam Tayang dan plotting' }, { status: 400 });
    if (!BISA_DISET.includes(konten.workflow_status)) {
      return NextResponse.json({ error: 'Produksi sudah dimulai, jam tayang tidak bisa diubah' }, { status: 400 });
    }
    const terkunci = alasanTerkunciReschedule(await kontenTerkunciReschedule(konten.id), 'Mengubah Jam Tayang');
    if (terkunci) return NextResponse.json({ error: terkunci }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal ?? '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(jam ?? '')) {
      return NextResponse.json({ error: 'Tanggal dan jam tayang wajib diisi' }, { status: 400 });
    }

    const now = await simNow();
    const jamTayang = toWib(tanggal, jam);
    const salah =
      cekJamTayangBesok(jamTayang, now) ??
      cekJarakJamTayang({
        jamTayang,
        waktuUnggah: (await getWaktuTahapan()).unggah,
        lainnya: await getJamTayangLain(konten.id),
      });
    if (salah) return NextResponse.json({ error: salah }, { status: 400 });

    await query(`UPDATE konten SET jam_tayang = $1, tanggal_tayang = $2 WHERE id = $3`, [jamTayang.toISOString(), tanggal, konten.id]);

    if (konten.workflow_status === 'belum_ada_jam_tayang') {
      await query(`UPDATE konten SET workflow_status = 'menunggu_plotting' WHERE id = $1`, [konten.id]);
      return NextResponse.json({ ok: true, new_status: 'menunggu_plotting', jam_tayang: jamTayang.toISOString() });
    }
    if (konten.workflow_status === 'menunggu_plotting') {
      // plotting sebelumnya (usulan) bisa jadi tidak valid lagi; cukup ditandai saat plotting ulang
      return NextResponse.json({ ok: true, new_status: 'menunggu_plotting', jam_tayang: jamTayang.toISOString() });
    }

    // status to_do: sudah diplot dan belum dimulai -> hitung ulang dan validasi ulang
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

    if (hasil.errors.length) {
      // jadwal lama tidak valid: PIC, bobot, dan jam Manager tetap tersimpan sebagai usulan
      await query(`DELETE FROM konten_tahap WHERE konten_id = $1`, [konten.id]);
      await query(
        `UPDATE konten SET workflow_status = 'menunggu_plotting', perlu_plot_ulang = TRUE, plotted_at = NULL,
                plotting_warnings = '[]'::jsonb WHERE id = $1`,
        [konten.id]
      );
      return NextResponse.json({
        ok: true,
        new_status: 'menunggu_plotting',
        perlu_plot_ulang: true,
        errors: hasil.errors,
        jam_tayang: jamTayang.toISOString(),
      });
    }

    const pics = await getKontenPics(konten.id);
    const warnings = [...hasil.warnings, ...(await findCollisions(konten.id, pics.map(p => p.id), hasil.tahap))];
    await query(
      `UPDATE konten_tahap SET rencana_mulai = $1, rencana_selesai = $2 WHERE konten_id = $3 AND tahap = 'unggah' AND attempt = 1`,
      [addMinutes(jamTayang, -durasiOf('unggah')).toISOString(), jamTayang.toISOString(), konten.id]
    );
    await query(`UPDATE konten SET plotting_warnings = $1::jsonb, perlu_plot_ulang = FALSE WHERE id = $2`, [
      JSON.stringify(warnings),
      konten.id,
    ]);
    return NextResponse.json({
      ok: true,
      new_status: 'to_do',
      perlu_plot_ulang: false,
      warnings,
      jam_tayang: jamTayang.toISOString(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
