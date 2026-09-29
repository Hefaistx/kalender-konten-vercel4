import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';

const TAHAP_BY_STATUS: Record<string, number> = {
  on_progress: 1,
  rejected_head_multimedia: 1,
  rejected_head_dm: 2,
  rejected_manager_smbd: 3,
};

const PENDING_STATUS_BY_TAHAP: Record<number, string> = {
  1: 'pending_head_multimedia',
  2: 'pending_head_dm',
  3: 'pending_manager_smbd',
};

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
    const tahap = TAHAP_BY_STATUS[status];
    if (!tahap) {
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

    await query(
      `INSERT INTO konten_link_submissions (konten_id, tahap, link, submitted_by_user_id) VALUES ($1,$2,$3,$4)`,
      [id, tahap, link.trim(), submitted_by_user_id]
    );

    const newStatus = PENDING_STATUS_BY_TAHAP[tahap];
    await query(`UPDATE konten SET workflow_status=$1 WHERE id=$2`, [newStatus, id]);

    return NextResponse.json({ ok: true, new_status: newStatus });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
