import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { simNow } from '@/lib/sim-clock';
import { TAHAP_BY_STATUS, addMinutes, statusSetelahApprovalAkhir } from '@/lib/sla';
import { aktifRow, closeTahap, getKonten, getTahapRows, makeAvailable, nextApproval } from '@/lib/sla-db';

const STAGES: Record<string, { role: string; tahap: number; pendingStatus: string; rejectedStatus: string; nextOnApprove: string }> = {
  pending_head_multimedia: { role: 'head_multimedia', tahap: 1, pendingStatus: 'pending_head_multimedia', rejectedStatus: 'rejected_head_multimedia', nextOnApprove: 'pending_head_dm' },
  pending_head_dm: { role: 'head_dm', tahap: 2, pendingStatus: 'pending_head_dm', rejectedStatus: 'rejected_head_dm', nextOnApprove: 'pending_manager_smbd' },
  pending_manager_smbd: { role: 'manager_smbd', tahap: 3, pendingStatus: 'pending_manager_smbd', rejectedStatus: 'rejected_manager_smbd', nextOnApprove: 'waiting_publish' },
};

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { action, alasan, foto_revisi, approver_user_id, tingkat_revisi_id } = await req.json();

    if (!approver_user_id) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 400 });
    if (action !== 'approve' && action !== 'reject') {
      return NextResponse.json({ error: 'Action tidak valid' }, { status: 400 });
    }
    if (action === 'reject' && !alasan?.trim()) {
      return NextResponse.json({ error: 'Keterangan reject wajib diisi' }, { status: 400 });
    }

    const konten = await getKonten(id);
    if (!konten) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });

    const approverRows = await query<{ role: string }>(`SELECT role FROM users WHERE id=$1`, [approver_user_id]);
    if (!approverRows.length) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 404 });

    const status = konten.workflow_status;
    const stage = STAGES[status];
    if (!stage) {
      return NextResponse.json({ error: 'Status tidak valid untuk approval ini' }, { status: 400 });
    }

    const approverRole = approverRows[0].role;
    if (approverRole !== stage.role) {
      return NextResponse.json({ error: 'Anda tidak berwenang melakukan approval pada tahap ini' }, { status: 403 });
    }

    // Reject pada konten ber-SLA wajib memilih tingkat revisi (Minor/Major) dari Master Durasi Revisi
    let tingkat: { id: number; tingkat: string; durasi_menit: number } | null = null;
    if (action === 'reject' && konten.plotted_at) {
      const rows = tingkat_revisi_id
        ? await query<{ id: number; tingkat: string; durasi_menit: number; jenis_konten_id: number }>(
            `SELECT id, tingkat, durasi_menit, jenis_konten_id FROM master_durasi_revisi WHERE id = $1`,
            [tingkat_revisi_id]
          )
        : [];
      if (!rows.length) return NextResponse.json({ error: 'Tingkat revisi wajib dipilih' }, { status: 400 });
      if (rows[0].jenis_konten_id !== konten.jenis_konten_id) {
        return NextResponse.json({ error: 'Tingkat revisi tidak sesuai dengan jenis konten ini' }, { status: 400 });
      }
      tingkat = rows[0];
    }

    const lastSubmission = await query<{ id: number }>(
      `SELECT id FROM konten_link_submissions WHERE konten_id=$1 ORDER BY created_at DESC, id DESC LIMIT 1`,
      [id]
    );
    const submissionId = lastSubmission.length ? lastSubmission[0].id : null;

    const now = await simNow();
    const nextOnApprove = stage.role === 'manager_smbd' ? statusSetelahApprovalAkhir(konten.kategori) : stage.nextOnApprove;
    const newStatus = action === 'approve' ? nextOnApprove : stage.rejectedStatus;

    await query(
      `INSERT INTO konten_approvals (konten_id, approver_user_id, submission_id, tahap, tipe, action, alasan, foto_revisi, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, approver_user_id, submissionId, stage.tahap, stage.role, action, alasan || null, foto_revisi || null, now.toISOString()]
    );

    await query(`UPDATE konten SET workflow_status=$1 WHERE id=$2`, [newStatus, id]);

    // SLA: selesaikan tahap approval ini, lalu buka tahap berikutnya (approve) atau jalur revisi (reject)
    if (konten.plotted_at) {
      const kode = TAHAP_BY_STATUS[status];
      const attempt = konten.current_attempt;
      const row = aktifRow(await getTahapRows(konten.id), kode, attempt);
      if (row) {
        await closeTahap(row, now, { keputusan: action, actorUserId: Number(approver_user_id) });
      }
      if (action === 'approve') {
        const next = nextApproval(kode);
        await makeAvailable(konten.id, next ?? 'unggah', attempt, now, konten.jam_tayang);
      } else if (tingkat) {
        await query(
          `INSERT INTO konten_tahap (konten_id, attempt, tahap, durasi_menit, tingkat_revisi, tersedia_at, batas_at)
           VALUES ($1, $2, 'revisi', $3, $4, $5, $6)`,
          [
            konten.id, attempt, tingkat.durasi_menit, tingkat.tingkat,
            now.toISOString(), addMinutes(now, tingkat.durasi_menit).toISOString(),
          ]
        );
      }
    }

    return NextResponse.json({ ok: true, new_status: newStatus });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
