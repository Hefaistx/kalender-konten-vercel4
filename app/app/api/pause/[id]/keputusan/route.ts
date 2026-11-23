import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { simNow } from '@/lib/sim-clock';
import { getKonten, getTahapRows, getUser } from '@/lib/sla-db';
import { getPauseRows, produksiAktifRow, putuskanPause } from '@/lib/pause-db';
import { PAUSE_TAHAP_ROLE } from '@/lib/pause';

// Keputusan Head Multimedia lalu Manager BDSM atas permintaan Pause. Tolak di tahap mana pun: konten tetap berjalan.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { action, alasan, user_id } = await req.json();
    if (action !== 'approve' && action !== 'reject') return NextResponse.json({ error: 'Action tidak valid' }, { status: 400 });

    const user = await getUser(user_id);
    if (!user) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 400 });
    const pause = (await getPauseRows('p.id = $1', [Number(id)]))[0];
    if (!pause) return NextResponse.json({ error: 'Permintaan Pause tidak ditemukan' }, { status: 404 });
    if (pause.status !== 'pending_head_multimedia' && pause.status !== 'pending_manager_smbd') {
      return NextResponse.json({ error: 'Permintaan Pause ini sudah diputuskan' }, { status: 400 });
    }
    if (PAUSE_TAHAP_ROLE[pause.status] !== user.role) {
      return NextResponse.json({ error: 'Anda tidak berwenang pada tahap ini' }, { status: 403 });
    }

    const konten = await getKonten(pause.konten_id);
    if (!konten) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });
    const produksiRow = produksiAktifRow(await getTahapRows(konten.id), pause.attempt);
    const sedangPause = (await query<{ sedang_pause: boolean }>(`SELECT sedang_pause FROM konten WHERE id = $1`, [konten.id]))[0]?.sedang_pause;
    if (!produksiRow || konten.current_attempt !== pause.attempt || sedangPause) {
      return NextResponse.json({ error: 'Konten tidak lagi dalam produksi atau revisi; permintaan tidak bisa diputuskan' }, { status: 400 });
    }

    const now = await simNow();
    const status = await putuskanPause({
      pause, role: user.role, userId: user.id, action, alasan: String(alasan ?? '').trim() || null, now, produksiRow,
    });
    if (!status) return NextResponse.json({ error: 'Permintaan Pause ini sudah diputuskan' }, { status: 400 });
    return NextResponse.json({ ok: true, status });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
