import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { simNow } from '@/lib/sim-clock';
import { cekTanggalNonSosmed, cekTanggalTayang, isNonSosmed, statusAwalKonten } from '@/lib/sla';
import { getPicOptions } from '@/lib/sla-db';

export async function GET() {
  try {
    const rows = await query(`
      SELECT k.*,
        (SELECT STRING_AGG(p.nama, ', ' ORDER BY p.nama)
         FROM konten_pic kpp JOIN master_pic p ON p.id = kpp.pic_id
         WHERE kpp.konten_id = k.id) AS pic_name,
        (SELECT row_to_json(t) FROM (
           SELECT tahap, attempt, tersedia_at, batas_at, durasi_menit, rencana_mulai
           FROM konten_tahap
           WHERE konten_id = k.id AND tersedia_at IS NOT NULL AND selesai_at IS NULL
           ORDER BY id DESC LIMIT 1) t) AS tahap_aktif,
        k.tanggal_tayang::text AS tanggal_tayang_str,
        EXISTS (SELECT 1 FROM konten_pause kps
                WHERE kps.konten_id = k.id AND kps.status IN ('pending_head_multimedia', 'pending_manager_smbd')) AS pause_terbuka,
        (SELECT kpd.sisa_menit FROM konten_pause kpd
         WHERE kpd.konten_id = k.id AND kpd.status = 'disetujui' ORDER BY kpd.id DESC LIMIT 1) AS pause_sisa_menit,
        EXISTS (SELECT 1 FROM konten_reschedule krs
                WHERE krs.status = 'menunggu' AND (krs.konten_a_id = k.id OR krs.konten_b_id = k.id)) AS reschedule_terbuka,
        (SELECT b.bobot FROM master_bobot_task b WHERE b.id = k.bobot_id) AS bobot,
        (SELECT kt.durasi_menit FROM konten_tahap kt WHERE kt.konten_id = k.id AND kt.tahap = 'produksi' AND kt.attempt = 1 LIMIT 1) AS produksi_durasi_menit,
        (SELECT row_to_json(x) FROM (SELECT rencana_mulai, rencana_selesai FROM konten_tahap
           WHERE konten_id = k.id AND tahap = 'produksi' AND attempt = 1 LIMIT 1) x) AS produksi_rencana,
        a.nama  AS akun_nama,
        j.nama  AS jenis_konten_nama,
        tc.nama AS tipe_konten_nama,
        (SELECT STRING_AGG(plat.nama, ', ' ORDER BY plat.nama)
         FROM konten_platform kplat
         JOIN master_platform plat ON plat.id = kplat.platform_id
         WHERE kplat.konten_id = k.id) AS platform_nama,
        STRING_AGG(ti.nama, ', ' ORDER BY ti.nama) AS target_insight_nama,
        (SELECT STRING_AGG(mp2.nama, ', ' ORDER BY mp2.nama)
         FROM konten_properti kp2
         JOIN master_properti mp2 ON mp2.id = kp2.properti_id
         WHERE kp2.konten_id = k.id) AS properti_nama,
        (SELECT ARRAY_AGG(kp3.properti_id ORDER BY kp3.properti_id)
         FROM konten_properti kp3
         WHERE kp3.konten_id = k.id) AS properti_ids,
        (SELECT json_agg(json_build_object('id', plat.id, 'nama', plat.nama, 'link_upload', kplat.link_upload) ORDER BY plat.nama)
         FROM konten_platform kplat
         JOIN master_platform plat ON plat.id = kplat.platform_id
         WHERE kplat.konten_id = k.id) AS platforms
      FROM konten k
      LEFT JOIN master_akun a ON a.id = k.akun_id
      LEFT JOIN master_jenis_konten j ON j.id = k.jenis_konten_id
      LEFT JOIN master_tipe_konten tc ON tc.id = k.tipe_konten_id
      LEFT JOIN konten_target_insights kti ON kti.konten_id = k.id
      LEFT JOIN master_target_insight ti ON ti.id = kti.target_insight_id
      GROUP BY k.id, a.nama, j.nama, tc.nama
      ORDER BY k.created_at ASC
    `);
    return NextResponse.json(rows);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      judul, tanggal_tayang,
      akun_id, platform_ids, jenis_konten_id, tipe_konten_id,
      target_insight_ids,
      tipe_lokasi, lokasi_kota, properti_ids,
      catatan, referensi_konten, materi,
      kategori,
    } = body;

    if (isNonSosmed(kategori)) return await buatNonSosmed(body);

    if (!judul?.trim() || !tanggal_tayang) {
      return NextResponse.json({ error: 'Judul dan tanggal tayang wajib diisi' }, { status: 400 });
    }
    const salahTanggal = cekTanggalTayang(String(tanggal_tayang).slice(0, 10), await simNow());
    if (salahTanggal) return NextResponse.json({ error: salahTanggal }, { status: 400 });
    if (!akun_id || !Array.isArray(platform_ids) || platform_ids.length === 0 || !jenis_konten_id || !tipe_lokasi) {
      return NextResponse.json({ error: 'Akun, Platform, Jenis Konten, dan Lokasi wajib dipilih' }, { status: 400 });
    }
    if (!Array.isArray(target_insight_ids) || target_insight_ids.length === 0) {
      return NextResponse.json({ error: 'Target Insight wajib dipilih minimal satu' }, { status: 400 });
    }

    const rows = await query(
      `INSERT INTO konten
         (judul, tanggal_tayang,
          akun_id, jenis_konten_id, tipe_konten_id,
          tipe_lokasi, lokasi_kota,
          catatan, referensi_konten, materi, workflow_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        judul.trim(), tanggal_tayang,
        akun_id || null,
        jenis_konten_id || null, tipe_konten_id || null,
        tipe_lokasi || null, lokasi_kota || null,
        catatan || null, referensi_konten || null, materi || null,
        // PIC dan tanggal produksi diisi Head Multimedia saat plotting, setelah Head Digital Marketing menetapkan jam tayang
        'belum_ada_jam_tayang',
      ]
    );

    const konten = rows[0] as { id: number };

    for (const pid of platform_ids) {
      await query(`INSERT INTO konten_platform (konten_id, platform_id) VALUES ($1,$2)`, [konten.id, pid]);
    }

    for (const tid of target_insight_ids) {
      await query(
        `INSERT INTO konten_target_insights (konten_id, target_insight_id) VALUES ($1,$2)`,
        [konten.id, tid]
      );
    }

    if (Array.isArray(properti_ids) && properti_ids.length > 0) {
      for (const pid of properti_ids) {
        await query(`INSERT INTO konten_properti (konten_id, properti_id) VALUES ($1,$2)`, [konten.id, pid]);
      }
    }

    return NextResponse.json(konten, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// Non-Sosmed: PIC dan Tanggal Produksi dipilih saat input, Tanggal Target opsional (kolom tanggal_tayang), tanpa Jam Tayang,
// plotting, tahap SLA, dan platform. Langsung to_do.
async function buatNonSosmed(body: Record<string, unknown>) {
  const { judul, tanggal_tayang, jenis_konten_id, tipe_konten_id, akun_id, tipe_lokasi, lokasi_kota, properti_ids, catatan, referensi_konten, materi, pic_id, tanggal_produksi } = body as {
    judul?: string; tanggal_tayang?: string | null; jenis_konten_id?: number; tipe_konten_id?: number; akun_id?: number;
    tipe_lokasi?: string; lokasi_kota?: string; properti_ids?: number[]; catatan?: string; referensi_konten?: string; materi?: string;
    pic_id?: number; tanggal_produksi?: string;
  };
  if (!judul?.trim()) return NextResponse.json({ error: 'Judul wajib diisi' }, { status: 400 });
  if (!jenis_konten_id) return NextResponse.json({ error: 'Jenis Konten wajib dipilih' }, { status: 400 });
  if (!pic_id) return NextResponse.json({ error: 'PIC wajib dipilih untuk konten Non-Sosmed' }, { status: 400 });
  const target = tanggal_tayang ? String(tanggal_tayang).slice(0, 10) : null;
  const salahTanggal = cekTanggalNonSosmed({ tanggalProduksi: tanggal_produksi ? String(tanggal_produksi).slice(0, 10) : null, tanggalTarget: target, now: await simNow() });
  if (salahTanggal) return NextResponse.json({ error: salahTanggal }, { status: 400 });
  const picOptions = await getPicOptions(jenis_konten_id);
  if (!picOptions.some(p => p.id === Number(pic_id))) {
    return NextResponse.json({ error: 'PIC tidak terdaftar untuk Jenis Konten ini' }, { status: 400 });
  }

  const rows = await query(
    `INSERT INTO konten
       (judul, tanggal_tayang, tanggal_produksi, kategori, akun_id, jenis_konten_id, tipe_konten_id,
        tipe_lokasi, lokasi_kota, catatan, referensi_konten, materi, workflow_status)
     VALUES ($1,$2,$3,'non_sosmed',$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    [
      judul.trim(), target, String(tanggal_produksi).slice(0, 10), akun_id || null, jenis_konten_id, tipe_konten_id || null,
      tipe_lokasi || null, lokasi_kota || null, catatan || null, referensi_konten || null, materi || null,
      statusAwalKonten('non_sosmed'),
    ]
  );
  const konten = rows[0] as { id: number };
  await query(`INSERT INTO konten_pic (konten_id, pic_id) VALUES ($1,$2)`, [konten.id, pic_id]);
  if (Array.isArray(properti_ids)) {
    for (const pid of properti_ids) {
      await query(`INSERT INTO konten_properti (konten_id, properti_id) VALUES ($1,$2)`, [konten.id, pid]);
    }
  }
  return NextResponse.json(konten, { status: 201 });
}
