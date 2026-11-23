import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { simNow } from '@/lib/sim-clock';
import { getKonten, getUser, isPicOfKonten } from '@/lib/sla-db';
import { getPauseOfKonten, lanjutkanPause } from '@/lib/pause-db';
import { bolehResume } from '@/lib/pause';

// PIC melanjutkan produksi setelah Pause. Tidak pernah diblokir; bentrok dengan konten lain hanya peringatan.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user_id } = await req.json();

    const user = await getUser(user_id);
    if (!user) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 400 });
    const konten = await getKonten(id);
    if (!konten) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });
    if (!(await isPicOfKonten(konten.id, user.name))) {
      return NextResponse.json({ error: 'Hanya PIC konten ini yang bisa Resume' }, { status: 403 });
    }

    const sedangPause = (await query<{ sedang_pause: boolean }>(`SELECT sedang_pause FROM konten WHERE id = $1`, [konten.id]))[0]?.sedang_pause ?? false;
    const tolak = bolehResume({ sedangPause });
    if (tolak) return NextResponse.json({ error: tolak }, { status: 400 });
    const pause = (await getPauseOfKonten(konten.id)).reverse().find(p => p.status === 'disetujui');
    if (!pause) return NextResponse.json({ error: 'Data Pause tidak ditemukan' }, { status: 404 });

    const now = await simNow();
    const hasil = await lanjutkanPause({ pause, kontenId: konten.id, now });
    if (!hasil) return NextResponse.json({ error: 'Konten sudah dilanjutkan' }, { status: 400 });
    const { deadline, warnings } = hasil;
    return NextResponse.json({ ok: true, deadline: deadline.toISOString(), warnings });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
