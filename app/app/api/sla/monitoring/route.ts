import { NextRequest, NextResponse } from 'next/server';
import { simNow } from '@/lib/sim-clock';
import { buildMonitoring } from '@/lib/sla-report';

// ?bulan=1..12&tahun=YYYY, keduanya opsional (berdasarkan tanggal tayang); kosong = semua periode
export async function GET(req: NextRequest) {
  try {
    const sp = new URL(req.url).searchParams;
    const bulan = Number(sp.get('bulan'));
    const tahun = Number(sp.get('tahun'));
    return NextResponse.json(
      await buildMonitoring(await simNow(), {
        bulan: Number.isInteger(bulan) && bulan >= 1 && bulan <= 12 ? bulan : undefined,
        tahun: Number.isInteger(tahun) && tahun >= 2000 && tahun <= 2100 ? tahun : undefined,
      })
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
