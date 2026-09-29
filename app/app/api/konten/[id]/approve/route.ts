import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';

const STAGES: Record<string, { role: string; tahap: number; pendingStatus: string; rejectedStatus: string; nextOnApprove: string }> = {
  pending_head_multimedia: { role: 'head_multimedia', tahap: 1, pendingStatus: 'pending_head_multimedia', rejectedStatus: 'rejected_head_multimedia', nextOnApprove: 'pending_head_dm' },
  pending_head_dm: { role: 'head_dm', tahap: 2, pendingStatus: 'pending_head_dm', rejectedStatus: 'rejected_head_dm', nextOnApprove: 'pending_manager_smbd' },
  pending_manager_smbd: { role: 'manager_smbd', tahap: 3, pendingStatus: 'pending_manager_smbd', rejectedStatus: 'rejected_manager_smbd', nextOnApprove: 'waiting_publish' },
};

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

    const lastSubmission = await query<{ id: number }>(
      `SELECT id FROM konten_link_submissions WHERE konten_id=$1 ORDER BY created_at DESC LIMIT 1`,
      [id]
    );
    const submissionId = lastSubmission.length ? lastSubmission[0].id : null;

    const newStatus = action === 'approve' ? stage.nextOnApprove : stage.rejectedStatus;

    await query(
      `INSERT INTO konten_approvals (konten_id, approver_user_id, submission_id, tahap, tipe, action, alasan, foto_revisi)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, approver_user_id, submissionId, stage.tahap, stage.role, action, alasan || null, foto_revisi || null]
    );

    await query(`UPDATE konten SET workflow_status=$1 WHERE id=$2`, [newStatus, id]);

    return NextResponse.json({ ok: true, new_status: newStatus });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
