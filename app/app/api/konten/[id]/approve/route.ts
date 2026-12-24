import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { STAGES } from '@/lib/workflow';
import { buildSnapshot } from '@/lib/snapshot';


export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { action, alasan, foto_revisi, approver_user_id } = await req.json();

    if (!approver_user_id) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 400 });
    if (action !== 'approve' && action !== 'reject') {
      return NextResponse.json({ error: 'Action tidak valid' }, { status: 400 });
    }
    if (action === 'reject' && !alasan?.trim()) {
      return NextResponse.json({ error: 'Keterangan reject wajib diisi' }, { status: 400 });
    }

    const kontenRows = await query<{ workflow_status: string }>(`SELECT workflow_status FROM konten WHERE id=$1`, [id]);
    if (!kontenRows.length) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });

    const approverRows = await query<{ role: string }>(`SELECT role FROM users WHERE id=$1`, [approver_user_id]);
    if (!approverRows.length) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });

    const status = kontenRows[0].workflow_status;
    const stage = STAGES[status];
    if (!stage) {
      return NextResponse.json({ error: 'Status tidak valid untuk approval ini' }, { status: 400 });
    }

    const approverRole = approverRows[0].role;
    if (approverRole !== stage.role) {
      return NextResponse.json({ error: 'Anda tidak berwenang melakukan approval pada tahap ini' }, { status: 403 });
    }

    const lastSubmission = stage.fase === 'hasil'
      ? await query<{ id: number }>(`SELECT id FROM konten_link_submissions WHERE konten_id=$1 ORDER BY created_at DESC LIMIT 1`, [id])
      : [];
    const submissionId = lastSubmission.length ? lastSubmission[0].id : null;

    const newStatus = action === 'approve' ? stage.next : stage.rejected;

    await query(
      `INSERT INTO konten_approvals (konten_id, approver_user_id, submission_id, tahap, tipe, action, alasan, foto_revisi, fase, snapshot)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id, approver_user_id, submissionId, stage.tahap, stage.role, action, alasan || null, foto_revisi || null, stage.fase,
        action === 'reject' && stage.fase === 'ide' ? JSON.stringify(await buildSnapshot(id)) : null]
    );

    await query(`UPDATE konten SET workflow_status=$1 WHERE id=$2`, [newStatus, id]);

    return NextResponse.json({ ok: true, new_status: newStatus });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
