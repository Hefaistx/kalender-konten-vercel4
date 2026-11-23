import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { formatKontenKode } from '@/lib/pic-utils';

// Konten yang bisa dipasangkan untuk Reschedule dengan konten `konten_id`: Sosmed, belum Mulai, berjam tayang,
// dan tidak sedang dalam permintaan Reschedule.
export async function GET(req: NextRequest) {
  try {
    const kontenId = Number(req.nextUrl.searchParams.get('konten_id'));
    if (!Number.isInteger(kontenId)) return NextResponse.json({ error: 'konten_id tidak valid' }, { status: 400 });
    const rows = await query<{ id: number; judul: string; materi: string | null; jenis: string | null; tgl: string; jam_tayang: string }>(
      `SELECT k.id, k.judul, k.materi, j.nama AS jenis, k.tanggal_tayang::text AS tgl, k.jam_tayang
       FROM konten k LEFT JOIN master_jenis_konten j ON j.id = k.jenis_konten_id
       WHERE k.id <> $1 AND k.kategori = 'sosmed' AND k.jam_tayang IS NOT NULL AND k.mulai_at IS NULL
         AND k.workflow_status IN ('menunggu_plotting', 'to_do')
         AND NOT EXISTS (
           SELECT 1 FROM konten_reschedule r
           WHERE r.status = 'menunggu' AND (r.konten_a_id = k.id OR r.konten_b_id = k.id)
         )
       ORDER BY k.jam_tayang`,
      [kontenId]
    ).catch(err => {
      if (/konten_reschedule.*does not exist/i.test(err instanceof Error ? err.message : String(err))) return [];
      throw err;
    });
    return NextResponse.json(
      rows.map(r => ({
        id: r.id,
        label: `${formatKontenKode({ id: r.id, jenis_konten_nama: r.jenis, tanggal_tayang: r.tgl })} "${r.materi || r.judul}"`,
        jam_tayang: r.jam_tayang,
      }))
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
