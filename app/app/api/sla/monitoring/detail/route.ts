import { NextRequest, NextResponse } from 'next/server';
import { simNow } from '@/lib/sim-clock';
import { DETAIL_JENIS, DetailJenis, buildMonitoringDetail } from '@/lib/sla-report';

// ?jenis=produksi|approval|publish&nama=<nama orang>&bulan=1..12&tahun=YYYY (bulan dan tahun opsional)
export async function GET(req: NextRequest) {
  try {
    const sp = new URL(req.url).searchParams;
    const jenis = sp.get('jenis') as DetailJenis;
    const nama = (sp.get('nama') ?? '').trim();
    if (!DETAIL_JENIS.includes(jenis) || !nama) return NextResponse.json({ error: 'jenis dan nama wajib diisi' }, { status: 400 });
    const bulan = Number(sp.get('bulan'));
    const tahun = Number(sp.get('tahun'));
    return NextResponse.json(
      await buildMonitoringDetail(await simNow(), jenis, nama, {
        bulan: Number.isInteger(bulan) && bulan >= 1 && bulan <= 12 ? bulan : undefined,
        tahun: Number.isInteger(tahun) && tahun >= 2000 && tahun <= 2100 ? tahun : undefined,
      })
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
