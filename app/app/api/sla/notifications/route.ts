import { NextRequest, NextResponse } from 'next/server';
import { simNow } from '@/lib/sim-clock';
import { buildNotifications } from '@/lib/sla-report';

// Notifikasi dihitung dari kondisi konten pada waktu simulasi (tidak disimpan).
export async function GET(req: NextRequest) {
  try {
    const userId = Number(new URL(req.url).searchParams.get('user_id'));
    if (!Number.isInteger(userId)) return NextResponse.json([]);
    return NextResponse.json(await buildNotifications(userId, await simNow()));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
