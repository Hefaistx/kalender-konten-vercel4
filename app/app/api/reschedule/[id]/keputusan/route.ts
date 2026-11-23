import { NextRequest, NextResponse } from 'next/server';
import { simNow } from '@/lib/sim-clock';
import { getUser } from '@/lib/sla-db';
import { getRescheduleRows, setujuiReschedule, tolakReschedule } from '@/lib/reschedule-db';

// Keputusan Manager BDSM (satu tahap). Setuju: Jam Tayang bertukar dan kedua konten dihitung ulang. Tolak: tidak ada perubahan.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { action, alasan, user_id } = await req.json();
    if (action !== 'approve' && action !== 'reject') return NextResponse.json({ error: 'Action tidak valid' }, { status: 400 });

    const user = await getUser(user_id);
    if (!user) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 400 });
    if (user.role !== 'manager_smbd') return NextResponse.json({ error: 'Hanya Manager BDSM yang bisa memutuskan Reschedule' }, { status: 403 });

    const reschedule = (await getRescheduleRows('r.id = $1', [Number(id)]))[0];
    if (!reschedule) return NextResponse.json({ error: 'Permintaan Reschedule tidak ditemukan' }, { status: 404 });
    if (reschedule.status !== 'menunggu') return NextResponse.json({ error: 'Permintaan Reschedule ini sudah diputuskan' }, { status: 400 });

    const now = await simNow();
    const alasanBersih = String(alasan ?? '').trim() || null;
    if (action === 'reject') {
      if (!(await tolakReschedule({ reschedule, userId: user.id, alasan: alasanBersih, now }))) {
        return NextResponse.json({ error: 'Permintaan Reschedule ini sudah diputuskan' }, { status: 400 });
      }
      return NextResponse.json({ ok: true, status: 'ditolak' });
    }
    const r = await setujuiReschedule({ reschedule, userId: user.id, alasan: alasanBersih, now });
    if ('error' in r) return NextResponse.json({ error: r.error }, { status: 400 });
    return NextResponse.json({ ok: true, status: 'disetujui', hasil: r.hasil });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
