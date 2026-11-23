import { NextRequest, NextResponse } from 'next/server';
import { authorizeMaster, isMasterKind, listMaster, saveMaster } from '@/lib/sla-master';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  try {
    const { kind } = await params;
    if (!isMasterKind(kind)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    return NextResponse.json(await listMaster(kind));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  try {
    const { kind } = await params;
    if (!isMasterKind(kind)) return NextResponse.json({ error: 'Not found' }, { status: 404 });
    const body = await req.json();
    const auth = await authorizeMaster(body.user_id);
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const result = await saveMaster(kind, body, auth.name);
    if ('error' in result) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json(result.row, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
