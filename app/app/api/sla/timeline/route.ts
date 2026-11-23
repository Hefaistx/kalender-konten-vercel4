import { NextRequest, NextResponse } from 'next/server';
import { simNow } from '@/lib/sim-clock';
import { wibDateStr } from '@/lib/sla';
import { buildTimeline } from '@/lib/sla-report';

// ?date=YYYY-MM-DD (default: hari ini menurut jam simulasi)
export async function GET(req: NextRequest) {
  try {
    const now = await simNow();
    const q = new URL(req.url).searchParams.get('date') ?? '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : wibDateStr(now);
    return NextResponse.json(await buildTimeline(date, now));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
