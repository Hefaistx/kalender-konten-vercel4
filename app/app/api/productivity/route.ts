import { NextRequest, NextResponse } from 'next/server';
import { buildProductivity } from '@/lib/productivity';

// ?bulan=1..12&tahun=YYYY&dari=YYYY-MM-DD&sampai=YYYY-MM-DD&pic=<id>, semuanya opsional (berdasarkan tanggal tayang)
export async function GET(req: NextRequest) {
  try {
    const sp = new URL(req.url).searchParams;
    const int = (k: string, min: number, max: number) => {
      const n = Number(sp.get(k));
      return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
    };
    const tgl = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(sp.get(k) ?? '') ? sp.get(k)! : undefined);
    return NextResponse.json(
      await buildProductivity({
        bulan: int('bulan', 1, 12), tahun: int('tahun', 2000, 2100),
        dari: tgl('dari'), sampai: tgl('sampai'), pic: int('pic', 1, 1_000_000),
      })
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
