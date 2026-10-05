import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';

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

    const kontenRows = await query<{ workflow_status: string; pic_id: number | null }>(
      `SELECT workflow_status, pic_id FROM konten WHERE id=$1`, [id]
    );
    if (!kontenRows.length) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });

    const status = kontenRows[0].workflow_status;
    if (!SUBMITTABLE_STATUSES.has(status) && !PENDING_STATUSES.has(status)) {
      return NextResponse.json({ error: 'Status tidak valid untuk submit link' }, { status: 400 });
    }

    const picId = kontenRows[0].pic_id;
    const picRows = picId ? await query<{ nama: string }>(`SELECT nama FROM master_pic WHERE id=$1`, [picId]) : [];
    const userRows = await query<{ name: string }>(`SELECT name FROM users WHERE id=$1`, [submitted_by_user_id]);
    if (!userRows.length) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });

    const picName = picRows.length ? picRows[0].nama : null;
    if (!picName || picName !== userRows[0].name) {
      return NextResponse.json({ error: 'Hanya PIC pemilik konten ini yang bisa submit link' }, { status: 403 });
    }

    if (PENDING_STATUSES.has(status)) {
      // Masih menunggu review (belum ada keputusan) → edit link di tempat, tidak menambah percobaan baru.
      const lastSubmission = await query<{ id: number }>(
        `SELECT id FROM konten_link_submissions WHERE konten_id=$1 ORDER BY created_at DESC LIMIT 1`, [id]
      );
      if (!lastSubmission.length) {
        return NextResponse.json({ error: 'Belum ada link yang bisa diedit' }, { status: 400 });
      }
      await query(
        `UPDATE konten_link_submissions SET link=$1, submitted_by_user_id=$2, created_at=NOW() WHERE id=$3`,
        [link.trim(), submitted_by_user_id, lastSubmission[0].id]
      );
      return NextResponse.json({ ok: true, new_status: status });
    }

    await query(
      `INSERT INTO konten_link_submissions (konten_id, tahap, link, submitted_by_user_id) VALUES ($1,$2,$3,$4)`,
      [id, SUBMIT_TAHAP, link.trim(), submitted_by_user_id]
    );

    await query(`UPDATE konten SET workflow_status=$1 WHERE id=$2`, [SUBMIT_STATUS, id]);

    return NextResponse.json({ ok: true, new_status: SUBMIT_STATUS });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
