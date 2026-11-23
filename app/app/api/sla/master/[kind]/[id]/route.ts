import { NextRequest, NextResponse } from 'next/server';
import { authorizeMaster, deleteMaster, getMaster, isEditOnly, isMasterKind, saveMaster } from '@/lib/sla-master';

type Ctx = { params: Promise<{ kind: string; id: string }> };

export async function GET(_req: NextRequest, { params }: Ctx) {
  try {
    const { kind, id } = await params;
    if (!isMasterKind(kind) || !Number.isInteger(Number(id))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const row = await getMaster(kind, Number(id));
    if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(row);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: Ctx) {
  try {
    const { kind, id } = await params;
    if (!isMasterKind(kind) || !Number.isInteger(Number(id))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const body = await req.json();
    const auth = await authorizeMaster(body.user_id);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const result = await saveMaster(kind, body, auth.name, Number(id));
    if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.error === 'Data tidak ditemukan' ? 404 : 400 });
    return NextResponse.json(result.row);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { kind, id } = await params;
    if (!isMasterKind(kind) || !Number.isInteger(Number(id))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    if (isEditOnly(kind)) return NextResponse.json({ error: 'Pengingat bersifat tetap dan tidak bisa dihapus' }, { status: 405 });
    const userId = new URL(req.url).searchParams.get('user_id');
    const auth = await authorizeMaster(userId);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    if (!(await deleteMaster(kind, Number(id), auth.name))) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
