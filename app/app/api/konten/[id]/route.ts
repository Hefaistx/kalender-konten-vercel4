import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { simNow } from '@/lib/sim-clock';
import { cekTanggalNonSosmed, cekTanggalTayang, isNonSosmed, projectTayang } from '@/lib/sla';
import { getKonten, getKontenPics, getPicOptions, getTahapRows } from '@/lib/sla-db';
import { getPauseOfKonten } from '@/lib/pause-db';
import { getRescheduleTerbuka, kontenTerkunciReschedule } from '@/lib/reschedule-db';
import { alasanTerkunciReschedule } from '@/lib/reschedule';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;

    const rows = await query(`
      SELECT k.*,
        (SELECT STRING_AGG(p.nama, ', ' ORDER BY p.nama)
         FROM konten_pic kpp JOIN master_pic p ON p.id = kpp.pic_id
         WHERE kpp.konten_id = k.id) AS pic_name,
        k.tanggal_tayang::text AS tanggal_tayang_str,
        k.tanggal_produksi::text AS tanggal_produksi_str,
        a.nama  AS akun_nama,
        j.nama  AS jenis_konten_nama,
        tc.nama AS tipe_konten_nama,
        (SELECT STRING_AGG(plat.nama, ', ' ORDER BY plat.nama)
         FROM konten_platform kplat
         JOIN master_platform plat ON plat.id = kplat.platform_id
         WHERE kplat.konten_id = k.id) AS platform_nama
      FROM konten k
      LEFT JOIN master_akun a ON a.id = k.akun_id
      LEFT JOIN master_jenis_konten j ON j.id = k.jenis_konten_id
      LEFT JOIN master_tipe_konten tc ON tc.id = k.tipe_konten_id
      WHERE k.id = $1
    `, [id]);

    if (!rows.length) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const platforms = await query<{ id: number; nama: string; link_upload: string | null }>(`
      SELECT plat.id, plat.nama, kplat.link_upload
      FROM konten_platform kplat
      JOIN master_platform plat ON plat.id = kplat.platform_id
      WHERE kplat.konten_id = $1
      ORDER BY plat.nama
    `, [id]);
    const platform_ids = platforms.map(p => p.id);

    const targetInsights = await query(`
      SELECT ti.id, ti.nama
      FROM konten_target_insights kti
      JOIN master_target_insight ti ON ti.id = kti.target_insight_id
      WHERE kti.konten_id = $1
      ORDER BY ti.nama
    `, [id]);

    const properti = await query(`
      SELECT mp.id, mp.nama, mp.kota
      FROM konten_properti kp
      JOIN master_properti mp ON mp.id = kp.properti_id
      WHERE kp.konten_id = $1
      ORDER BY mp.kota, mp.nama
    `, [id]);

    const uploads = await query(`
      SELECT ku.*, u.name AS uploader_name
      FROM konten_uploads ku
      LEFT JOIN users u ON u.id = ku.uploader_user_id
      WHERE ku.konten_id = $1 ORDER BY ku.created_at
    `, [id]);

    const approvals = await query(`
      SELECT ka.*, u.name AS approver_name
      FROM konten_approvals ka
      LEFT JOIN users u ON u.id = ka.approver_user_id
      WHERE ka.konten_id = $1 ORDER BY ka.created_at
    `, [id]);

    const linkSubmissions = await query(`
      SELECT kls.*, u.name AS submitted_by_name
      FROM konten_link_submissions kls
      LEFT JOIN users u ON u.id = kls.submitted_by_user_id
      WHERE kls.konten_id = $1 ORDER BY kls.created_at
    `, [id]);

    // Service Level: rencana vs aktual per tahap, estimasi tayang berjalan, dan opsi tingkat revisi
    const k = rows[0] as { workflow_status: string; jam_tayang: Date | null; current_attempt: number; plotted_at: Date | null; jenis_konten_id: number | null; bobot_id: number | null };
    const now = await simNow();
    const tahap = await getTahapRows(Number(id));
    const pics = await getKontenPics(Number(id));
    const projection =
      k.plotted_at && k.jam_tayang
        ? projectTayang({ now, jamTayang: new Date(k.jam_tayang), status: k.workflow_status, attempt: k.current_attempt, rows: tahap })
        : null;
    const tingkatRevisi = k.jenis_konten_id
      ? await query(
          `SELECT id, tingkat, durasi_menit FROM master_durasi_revisi WHERE jenis_konten_id = $1 ORDER BY durasi_menit, tingkat`,
          [k.jenis_konten_id]
        )
      : [];
    const bobot = k.bobot_id
      ? (await query(`SELECT id, bobot, durasi_menit FROM master_bobot_task WHERE id = $1`, [k.bobot_id]))[0] ?? null
      : null;

    return NextResponse.json({
      ...rows[0], platform_ids, platforms, target_insights: targetInsights, properti, uploads, approvals,
      link_submissions: linkSubmissions,
      pauses: await getPauseOfKonten(Number(id)),
      reschedule_terbuka: await getRescheduleTerbuka(Number(id)).catch(() => undefined) ?? null,
      now: now.toISOString(), pics, tahap, projection, tingkat_revisi_options: tingkatRevisi, bobot,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json();
    const {
      judul, tanggal_tayang,
      akun_id, platform_ids = [], jenis_konten_id, tipe_konten_id,
      target_insight_ids = [],
      catatan, tipe_lokasi, lokasi_kota,
      referensi_konten, materi, properti_ids = [],
    } = body;

    const existing = await getKonten(id);
    if (existing && isNonSosmed(existing.kategori)) return await ubahNonSosmed(id, existing, body);

    if (!judul?.trim() || !tanggal_tayang) {
      return NextResponse.json({ error: 'Judul dan tanggal tayang wajib diisi' }, { status: 400 });
    }
    if (!akun_id || platform_ids.length === 0 || !jenis_konten_id || !tipe_lokasi) {
      return NextResponse.json({ error: 'Akun, Platform, Jenis Konten, dan Lokasi wajib dipilih' }, { status: 400 });
    }
    if (!Array.isArray(target_insight_ids) || target_insight_ids.length === 0) {
      return NextResponse.json({ error: 'Target Insight wajib dipilih minimal satu' }, { status: 400 });
    }

    // Tanggal Tayang ikut Jam Tayang; hanya divalidasi bila tanggalnya diubah
    const lama = await query<{ tgl: string; jam_tayang: Date | null }>(`SELECT tanggal_tayang::text AS tgl, jam_tayang FROM konten WHERE id = $1`, [id]);
    const tanggalBaru = String(tanggal_tayang).slice(0, 10);
    if (lama[0] && lama[0].tgl !== tanggalBaru) {
      const terkunci = alasanTerkunciReschedule(await kontenTerkunciReschedule(Number(id)), 'Mengubah Tanggal Tayang');
      if (terkunci) return NextResponse.json({ error: terkunci }, { status: 409 });
      if (lama[0].jam_tayang) {
        return NextResponse.json({ error: 'Konten sudah punya Jam Tayang; ubah tanggal lewat Set Jam Tayang agar keduanya tetap selaras' }, { status: 400 });
      }
      const salahTanggal = cekTanggalTayang(tanggalBaru, await simNow());
      if (salahTanggal) return NextResponse.json({ error: salahTanggal }, { status: 400 });
    }

    await query(`
      UPDATE konten SET
        judul = $1, tanggal_tayang = $2,
        akun_id = $3,
        jenis_konten_id = $4, tipe_konten_id = $5,
        catatan = $6, tipe_lokasi = $7, lokasi_kota = $8,
        referensi_konten = $9, materi = $10
      WHERE id = $11
    `, [
      judul, tanggal_tayang,
      akun_id || null,
      jenis_konten_id || null, tipe_konten_id || null,
      catatan || null, tipe_lokasi || null,
      lokasi_kota || null, referensi_konten || null, materi || null, id,
    ]);

    await query(`DELETE FROM konten_platform WHERE konten_id = $1 AND platform_id <> ALL($2::int[])`, [id, platform_ids]);
    for (const pid of platform_ids) {
      await query(`INSERT INTO konten_platform (konten_id, platform_id) VALUES ($1,$2) ON CONFLICT (konten_id, platform_id) DO NOTHING`, [id, pid]);
    }

    await query(`DELETE FROM konten_target_insights WHERE konten_id = $1`, [id]);
    for (const tid of target_insight_ids) {
      await query(
        `INSERT INTO konten_target_insights (konten_id, target_insight_id) VALUES ($1, $2)`,
        [id, tid]
      );
    }

    await query(`DELETE FROM konten_properti WHERE konten_id = $1`, [id]);
    for (const pid of properti_ids) {
      await query(`INSERT INTO konten_properti (konten_id, properti_id) VALUES ($1, $2)`, [id, pid]);
    }

    return NextResponse.json({ id: Number(id) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// Non-Sosmed: Tanggal Target opsional; PIC dan Tanggal Produksi hanya bisa diubah sebelum Mulai.
async function ubahNonSosmed(id: string, konten: { workflow_status: string; tanggal_produksi: string | null }, body: Record<string, unknown>) {
  const { judul, tanggal_tayang, akun_id, jenis_konten_id, tipe_konten_id, catatan, tipe_lokasi, lokasi_kota, referensi_konten, materi, properti_ids = [], pic_id, tanggal_produksi } = body as {
    judul?: string; tanggal_tayang?: string | null; akun_id?: number; jenis_konten_id?: number; tipe_konten_id?: number; catatan?: string;
    tipe_lokasi?: string; lokasi_kota?: string; referensi_konten?: string; materi?: string; properti_ids?: number[]; pic_id?: number; tanggal_produksi?: string;
  };
  if (!judul?.trim()) return NextResponse.json({ error: 'Judul wajib diisi' }, { status: 400 });
  if (!jenis_konten_id) return NextResponse.json({ error: 'Jenis Konten wajib dipilih' }, { status: 400 });
  const target = tanggal_tayang ? String(tanggal_tayang).slice(0, 10) : null;
  const belumMulai = konten.workflow_status === 'to_do';
  const produksi = belumMulai ? (tanggal_produksi ? String(tanggal_produksi).slice(0, 10) : null) : konten.tanggal_produksi;
  // Tanggal Produksi yang sudah ada dan tidak diubah tidak diperiksa terhadap hari ini lagi
  const produksiBerubah = produksi !== konten.tanggal_produksi;
  const now = await simNow();
  const salah = produksiBerubah
    ? cekTanggalNonSosmed({ tanggalProduksi: produksi, tanggalTarget: target, now })
    : target && produksi && produksi > target ? 'Tanggal Produksi tidak boleh setelah Tanggal Target.' : null;
  if (salah) return NextResponse.json({ error: salah }, { status: 400 });
  if (belumMulai) {
    if (!pic_id) return NextResponse.json({ error: 'PIC wajib dipilih untuk konten Non-Sosmed' }, { status: 400 });
    const opsi = await getPicOptions(jenis_konten_id);
    if (!opsi.some(p => p.id === Number(pic_id))) return NextResponse.json({ error: 'PIC tidak terdaftar untuk Jenis Konten ini' }, { status: 400 });
  }

  await query(
    `UPDATE konten SET judul = $1, tanggal_tayang = $2, tanggal_produksi = $3, akun_id = $4, jenis_konten_id = $5, tipe_konten_id = $6,
       catatan = $7, tipe_lokasi = $8, lokasi_kota = $9, referensi_konten = $10, materi = $11 WHERE id = $12`,
    [judul.trim(), target, produksi, akun_id || null, jenis_konten_id, tipe_konten_id || null, catatan || null, tipe_lokasi || null,
      lokasi_kota || null, referensi_konten || null, materi || null, id]
  );
  if (belumMulai) {
    await query(`DELETE FROM konten_pic WHERE konten_id = $1`, [id]);
    await query(`INSERT INTO konten_pic (konten_id, pic_id) VALUES ($1,$2)`, [id, pic_id]);
  }
  await query(`DELETE FROM konten_properti WHERE konten_id = $1`, [id]);
  for (const pid of properti_ids) {
    await query(`INSERT INTO konten_properti (konten_id, properti_id) VALUES ($1, $2)`, [id, pid]);
  }
  return NextResponse.json({ id: Number(id) });
}

// Mulai dikerjakan lewat POST /api/konten/[id]/mulai (oleh PIC); to_do dihasilkan oleh plotting.
const ALLOWED_STATUSES = ['done', 'cancelled'];

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { workflow_status } = await req.json();
    if (!ALLOWED_STATUSES.includes(workflow_status)) {
      return NextResponse.json({ error: 'Status tidak valid' }, { status: 400 });
    }
    const rows = await query<{ id: number }>(`UPDATE konten SET workflow_status = $1 WHERE id = $2 RETURNING id`, [workflow_status, id]);
    if (!rows.length) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    await query(`DELETE FROM konten WHERE id = $1`, [id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
