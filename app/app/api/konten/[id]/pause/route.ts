import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { simNow } from '@/lib/sim-clock';
import { getKonten, getTahapRows, getUser, isPicOfKonten } from '@/lib/sla-db';
import { getPauseOfKonten, pauseTerbuka, produksiAktifRow } from '@/lib/pause-db';
import { bolehAjukanPause } from '@/lib/pause';

// PIC mengajukan Pause (dengan alasan) saat konten diproduksi atau direvisi.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user_id, alasan } = await req.json();

    const user = await getUser(user_id);
    if (!user) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 400 });
    if (!String(alasan ?? '').trim()) return NextResponse.json({ error: 'Alasan Pause wajib diisi' }, { status: 400 });
    const konten = await getKonten(id);
    if (!konten) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });
    if (!(await isPicOfKonten(konten.id, user.name))) {
      return NextResponse.json({ error: 'Hanya PIC konten ini yang bisa mengajukan Pause' }, { status: 403 });
    }

    const aktif = produksiAktifRow(await getTahapRows(konten.id), konten.current_attempt);
    const sedangPause = (await query<{ sedang_pause: boolean }>(`SELECT sedang_pause FROM konten WHERE id = $1`, [konten.id]))[0]?.sedang_pause ?? false;
    const tolak = bolehAjukanPause({
      status: konten.workflow_status,
      tahapAktif: (aktif?.tahap as 'produksi' | 'revisi' | undefined) ?? null,
      sedangPause,
      adaPermintaanTerbuka: !!pauseTerbuka(await getPauseOfKonten(konten.id)),
    });
    if (tolak) return NextResponse.json({ error: tolak }, { status: 400 });

    const now = await simNow();
    const rows = await query<{ id: number }>(
      `INSERT INTO konten_pause (konten_id, attempt, tahap, pic_user_id, alasan, status, diajukan_at)
       VALUES ($1, $2, $3, $4, $5, 'pending_head_multimedia', $6) RETURNING id`,
      [konten.id, konten.current_attempt, aktif!.tahap, user.id, String(alasan).trim(), now.toISOString()]
    );
    return NextResponse.json({ ok: true, pause_id: rows[0].id });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
