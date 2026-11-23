import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { simNow } from '@/lib/sim-clock';
import { buildPlotting } from '@/lib/plotting';
import { getKonten, getKontenPics, getPicOptions, getUser, getWaktuTahapan, replacePlan } from '@/lib/sla-db';
import { alasanTerkunciReschedule } from '@/lib/reschedule';
import { kontenTerkunciReschedule } from '@/lib/reschedule-db';
import { punyaSla, wibDateStr, wibHHmm } from '@/lib/sla';

const BISA_DIPLOT = ['menunggu_plotting', 'to_do'];

// Data untuk halaman plotting: opsi PIC, bobot sesuai jenis konten, durasi master, dan usulan terakhir.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const konten = await getKonten(id);
    if (!konten) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });

    const now = await simNow();
    const [picOptions, waktu, pics] = await Promise.all([getPicOptions(konten.jenis_konten_id), getWaktuTahapan(), getKontenPics(konten.id)]);
    const bobotOptions = konten.jenis_konten_id
      ? await query(
          `SELECT id, bobot, durasi_menit FROM master_bobot_task WHERE jenis_konten_id = $1 ORDER BY bobot DESC`,
          [konten.jenis_konten_id]
        )
      : [];
    const meta = await query<{ jenis_nama: string | null; tanggal_tayang: string; materi: string | null; referensi_konten: string | null }>(
      `SELECT j.nama AS jenis_nama, k.tanggal_tayang::text AS tanggal_tayang, k.materi, k.referensi_konten
       FROM konten k LEFT JOIN master_jenis_konten j ON j.id = k.jenis_konten_id WHERE k.id = $1`,
      [konten.id]
    );

    return NextResponse.json({
      konten: {
        id: konten.id,
        judul: konten.judul,
        workflow_status: konten.workflow_status,
        jenis_konten_id: konten.jenis_konten_id,
        jenis_konten_nama: meta[0]?.jenis_nama ?? null,
        jam_tayang: konten.jam_tayang,
        materi: meta[0]?.materi ?? null,
        referensi_konten: meta[0]?.referensi_konten ?? null,
        perlu_plot_ulang: konten.perlu_plot_ulang,
      },
      now: now.toISOString(),
      pic_options: picOptions,
      bobot_options: bobotOptions,
      waktu_tahapan: waktu,
      usulan: {
        pic_ids: pics.map(p => p.id),
        bobot_id: konten.bobot_id,
        tanggal_produksi: konten.tanggal_produksi,
        jam_manager: konten.jam_manager ? wibHHmm(konten.jam_manager) : null,
        tanggal_default: konten.jam_tayang ? wibDateStr(konten.jam_tayang) : meta[0]?.tanggal_tayang ?? null,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// Head Multimedia: PIC, bobot, tanggal produksi, jam Manager. preview=true hanya menghitung.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { user_id, pic_ids, bobot_id, tanggal_produksi, jam_manager, preview } = body;

    const user = await getUser(user_id);
    if (!user) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 400 });
    if (user.role !== 'head_multimedia') {
      return NextResponse.json({ error: 'Plotting hanya bisa dilakukan Head Multimedia' }, { status: 403 });
    }
    const konten = await getKonten(id);
    if (!konten) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });
    if (!punyaSla(konten.kategori)) return NextResponse.json({ error: 'Konten Non-Sosmed tidak memakai Jam Tayang dan plotting' }, { status: 400 });
    if (!BISA_DIPLOT.includes(konten.workflow_status)) {
      return NextResponse.json(
        {
          error:
            konten.workflow_status === 'belum_ada_jam_tayang'
              ? 'Jam tayang belum diset oleh Head Digital Marketing'
              : 'Produksi sudah dimulai, plotting tidak bisa diubah',
        },
        { status: 400 }
      );
    }

    const terkunci = alasanTerkunciReschedule(await kontenTerkunciReschedule(konten.id), 'Mengubah plotting');
    if (terkunci) return NextResponse.json({ error: terkunci }, { status: 400 });

    const picIds: number[] = Array.isArray(pic_ids) ? pic_ids.map(Number).filter(Number.isInteger) : [];
    const now = await simNow();
    const r = await buildPlotting({
      konten,
      picIds,
      bobotId: Number(bobot_id),
      tanggalProduksi: tanggal_produksi,
      jamManager: jam_manager,
      now,
    });

    const view = { plan: r.plan, errors: r.errors, warnings: r.warnings, durasi: r.durasi, now: now.toISOString() };
    if (preview) return NextResponse.json(view);
    if (r.errors.length || !r.jamManager || !r.bobot) {
      return NextResponse.json({ error: r.errors[0] ?? 'Plotting tidak valid', ...view }, { status: 400 });
    }

    await replacePlan(konten.id, r.plan, now);
    await query(`DELETE FROM konten_pic WHERE konten_id = $1`, [konten.id]);
    for (const pid of picIds) {
      await query(`INSERT INTO konten_pic (konten_id, pic_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [konten.id, pid]);
    }
    await query(
      `UPDATE konten SET pic_id = $1, bobot_id = $2, tanggal_produksi = $3, jam_manager = $4,
              plotted_at = $5, plotted_by = $6, plotting_warnings = $7::jsonb, perlu_plot_ulang = FALSE,
              workflow_status = 'to_do', mulai_at = NULL, current_attempt = 1, kelebihan_tayang_menit = NULL
       WHERE id = $8`,
      [picIds[0], r.bobot.id, tanggal_produksi, r.jamManager.toISOString(), now.toISOString(), user.id, JSON.stringify(r.warnings), konten.id]
    );
    return NextResponse.json({ ok: true, ...view });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
