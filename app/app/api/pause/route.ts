import { NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { simNow } from '@/lib/sim-clock';
import { getPauseRows, produksiAktifRow } from '@/lib/pause-db';
import { PAUSE_PENDING } from '@/lib/pause';
import { getTahapRows } from '@/lib/sla-db';
import { diffMinutes } from '@/lib/sla';

// Daftar permintaan Pause yang masih menunggu keputusan, untuk menu Approval. Sisa waktu dihitung pada waktu simulasi.
export async function GET() {
  try {
    const now = await simNow();
    const rows = await getPauseRows(`p.status = ANY($1::text[])`, [PAUSE_PENDING]);
    const out = [];
    for (const p of rows) {
      const k = (await query<{ current_attempt: number }>(`SELECT current_attempt FROM konten WHERE id = $1`, [p.konten_id]))[0];
      const aktif = k ? produksiAktifRow(await getTahapRows(p.konten_id), k.current_attempt) : undefined;
      const sisa = aktif?.batas_at ? Math.max(0, Math.ceil(diffMinutes(aktif.batas_at, now))) : null;
      out.push({ ...p, sisa_menit_saat_ini: sisa });
    }
    return NextResponse.json(out);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
