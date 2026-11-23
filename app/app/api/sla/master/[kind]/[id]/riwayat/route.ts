import { NextRequest, NextResponse } from 'next/server';
import { isMasterKind, listRiwayat, tabelRiwayatBelumAda } from '@/lib/sla-master';

type Ctx = { params: Promise<{ kind: string; id: string }> };

// Riwayat perubahan satu data master (terbaru di atas)
export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const { kind, id } = await params;
    if (!isMasterKind(kind) || !Number.isInteger(Number(id))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(await listRiwayat(kind, Number(id)));
  } catch (err) {
    if (tabelRiwayatBelumAda(err)) return NextResponse.json({ error: 'Riwayat belum aktif: tabel belum dibuat, jalankan /api/migrate-sla.', belumAktif: true }, { status: 503 });
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
