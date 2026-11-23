import { NextRequest, NextResponse } from 'next/server';
import { advanceClock, clockState, resetClock, setClock } from '@/lib/sim-clock';
import { toWib } from '@/lib/sla';

function payload(s: { now: Date; frozen: boolean; offsetSeconds: number }) {
  return { now: s.now.toISOString(), frozen: s.frozen, offsetSeconds: s.offsetSeconds, real: new Date().toISOString() };
}

export async function GET() {
  try {
    return NextResponse.json(payload(await clockState()));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// { action: 'set', tanggal: 'YYYY-MM-DD', jam: 'HH:mm', freeze?: boolean } | { action: 'advance', minutes } | { action: 'reset' }
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (body.action === 'reset') return NextResponse.json(payload(await resetClock()));
    if (body.action === 'advance') {
      const minutes = Number(body.minutes);
      if (!Number.isFinite(minutes) || minutes === 0) {
        return NextResponse.json({ error: 'Menit tidak valid' }, { status: 400 });
      }
      return NextResponse.json(payload(await advanceClock(minutes)));
    }
    if (body.action === 'set') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.tanggal ?? '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.jam ?? '')) {
        return NextResponse.json({ error: 'Tanggal (YYYY-MM-DD) dan jam (HH:mm) wajib diisi' }, { status: 400 });
      }
      const iso = toWib(body.tanggal, body.jam).toISOString();
      return NextResponse.json(payload(await setClock({ iso, freeze: body.freeze !== false })));
    }
    return NextResponse.json({ error: 'Action tidak dikenal' }, { status: 400 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
