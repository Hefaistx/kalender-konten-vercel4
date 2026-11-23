import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { simNow } from '@/lib/sim-clock';
import { getKonten, getUser, isPicOfKonten } from '@/lib/sla-db';
import { alasanTerkunciReschedule } from '@/lib/reschedule';
import { kontenTerkunciReschedule } from '@/lib/reschedule-db';

// PIC menekan "Mulai": to_do -> on_progress. Waktu mulai aktual dicatat (boleh lebih awal/lambat dari rencana).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user_id } = await req.json();

    const user = await getUser(user_id);
    if (!user) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 400 });
    const konten = await getKonten(id);
    if (!konten) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });
    if (konten.workflow_status !== 'to_do') {
      return NextResponse.json({ error: 'Konten belum siap dikerjakan (belum diplot) atau sudah dimulai' }, { status: 400 });
    }
    if (!(await isPicOfKonten(konten.id, user.name))) {
      return NextResponse.json({ error: 'Hanya PIC konten ini yang bisa menekan Mulai' }, { status: 403 });
    }
    const terkunci = alasanTerkunciReschedule(await kontenTerkunciReschedule(konten.id), 'Mulai');
    if (terkunci) return NextResponse.json({ error: terkunci }, { status: 400 });

    const now = await simNow();
    await query(`UPDATE konten SET workflow_status = 'on_progress', mulai_at = $1 WHERE id = $2`, [now.toISOString(), konten.id]);
    await query(
      `UPDATE konten_tahap SET mulai_at = $1 WHERE konten_id = $2 AND tahap = 'produksi' AND attempt = 1 AND mulai_at IS NULL`,
      [now.toISOString(), konten.id]
    );
    return NextResponse.json({ ok: true, new_status: 'on_progress', mulai_at: now.toISOString() });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
