import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { simNow } from '@/lib/sim-clock';
import { batalkanPauseTerbuka } from '@/lib/pause-db';
import { aktifRow, closeTahap, getKonten, getKontenPics, getTahapRows, makeAvailable } from '@/lib/sla-db';

const SUBMITTABLE_STATUSES = new Set([
  'on_progress', 'rejected_head_multimedia', 'rejected_head_dm', 'rejected_manager_smbd',
]);

const PENDING_STATUSES = new Set([
  'pending_head_multimedia', 'pending_head_dm', 'pending_manager_smbd',
]);

// Reject di tahap manapun mengembalikan proses ke tahap 1 (Head Multimedia) saat submit ulang.
const SUBMIT_TAHAP = 1;
const SUBMIT_STATUS = 'pending_head_multimedia';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { link, submitted_by_user_id } = await req.json();

    if (!link?.trim()) return NextResponse.json({ error: 'Link wajib diisi' }, { status: 400 });
    if (!submitted_by_user_id) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 400 });

    const konten = await getKonten(id);
    if (!konten) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });

    const status = konten.workflow_status;
    if (!SUBMITTABLE_STATUSES.has(status) && !PENDING_STATUSES.has(status)) {
      return NextResponse.json({ error: 'Status tidak valid untuk submit link' }, { status: 400 });
    }

    const userRows = await query<{ id: number; name: string }>(`SELECT id, name FROM users WHERE id=$1`, [submitted_by_user_id]);
    if (!userRows.length) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });

    // PIC jamak: siapa pun di antara PIC boleh submit. Data lama (tanpa konten_pic) memakai pic_id.
    let picNames = (await getKontenPics(konten.id)).map(p => p.nama);
    if (!picNames.length) {
      const legacy = await query<{ nama: string }>(
        `SELECT mp.nama FROM konten k JOIN master_pic mp ON mp.id = k.pic_id WHERE k.id = $1`,
        [konten.id]
      );
      picNames = legacy.map(l => l.nama);
    }
    if (!picNames.includes(userRows[0].name)) {
      return NextResponse.json({ error: 'Hanya PIC konten ini yang bisa submit link' }, { status: 403 });
    }

    const now = await simNow();

    if (!PENDING_STATUSES.has(status)) {
      // Pause: konten yang sedang dijeda harus di-Resume dulu; permintaan Pause yang belum diputuskan gugur.
      const paused = await query<{ sedang_pause: boolean }>(`SELECT sedang_pause FROM konten WHERE id = $1`, [konten.id]);
      if (paused[0]?.sedang_pause) {
        return NextResponse.json({ error: 'Konten sedang dijeda (Pause). Lanjutkan (Resume) dulu sebelum submit link.' }, { status: 400 });
      }
      await batalkanPauseTerbuka(konten.id);
    }

    if (PENDING_STATUSES.has(status)) {
      // Masih menunggu review (belum ada keputusan) -> edit link di tempat, tidak menambah percobaan baru.
      // Waktu submit asli tidak boleh bergeser (dasar SLA), jadi hanya edited_at yang dicatat.
      const lastSubmission = await query<{ id: number }>(
        `SELECT id FROM konten_link_submissions WHERE konten_id=$1 ORDER BY created_at DESC, id DESC LIMIT 1`, [id]
      );
      if (!lastSubmission.length) {
        return NextResponse.json({ error: 'Belum ada link yang bisa diedit' }, { status: 400 });
      }
      await query(
        `UPDATE konten_link_submissions SET link=$1, submitted_by_user_id=$2, edited_at=$3 WHERE id=$4`,
        [link.trim(), submitted_by_user_id, now.toISOString(), lastSubmission[0].id]
      );
      return NextResponse.json({ ok: true, new_status: status });
    }

    await query(
      `INSERT INTO konten_link_submissions (konten_id, tahap, link, submitted_by_user_id, created_at) VALUES ($1,$2,$3,$4,$5)`,
      [id, SUBMIT_TAHAP, link.trim(), submitted_by_user_id, now.toISOString()]
    );
    await query(`UPDATE konten SET workflow_status=$1 WHERE id=$2`, [SUBMIT_STATUS, id]);

    // SLA: tutup produksi (percobaan 1) atau revisi, lalu buka tahap 1 untuk Head Multimedia
    if (konten.plotted_at) {
      const rows = await getTahapRows(konten.id);
      let attempt = konten.current_attempt;
      if (status === 'on_progress') {
        const prod = aktifRow(rows, 'produksi', attempt);
        if (prod) await closeTahap(prod, now, { actorUserId: Number(submitted_by_user_id) });
      } else {
        const revisi = aktifRow(rows, 'revisi', attempt);
        if (revisi) await closeTahap(revisi, now, { actorUserId: Number(submitted_by_user_id) });
        attempt += 1;
        await query(`UPDATE konten SET current_attempt = $1 WHERE id = $2`, [attempt, konten.id]);
      }
      await makeAvailable(konten.id, 'head_multimedia', attempt, now, konten.jam_tayang);
    }

    return NextResponse.json({ ok: true, new_status: SUBMIT_STATUS });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
