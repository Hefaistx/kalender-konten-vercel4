import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { simNow } from '@/lib/sim-clock';
import { getKonten, getUser } from '@/lib/sla-db';
import { formatKontenKode } from '@/lib/pic-utils';
import { bolehMengajukanReschedule } from '@/lib/reschedule';
import { getRescheduleRows, getRescheduleTerbuka, keKontenReschedule } from '@/lib/reschedule-db';

type Info = { id: number; judul: string; materi: string | null; jenis: string | null; tgl: string };

async function label(ids: number[]): Promise<Map<number, string>> {
  const rows = await query<Info>(
    `SELECT k.id, k.judul, k.materi, j.nama AS jenis, k.tanggal_tayang::text AS tgl
     FROM konten k LEFT JOIN master_jenis_konten j ON j.id = k.jenis_konten_id WHERE k.id = ANY($1::int[])`,
    [ids]
  );
  return new Map(rows.map(r => [r.id, `${formatKontenKode({ id: r.id, jenis_konten_nama: r.jenis, tanggal_tayang: r.tgl })} "${r.materi || r.judul}"`]));
}

// Daftar permintaan Reschedule yang menunggu keputusan, untuk menu Approval (Jam Tayang sebelum dan sesudah).
export async function GET() {
  try {
    const rows = await getRescheduleRows(`r.status = 'menunggu'`);
    const labels = await label(rows.flatMap(r => [r.konten_a_id, r.konten_b_id]));
    return NextResponse.json(
      rows.map(r => ({
        id: r.id,
        konten_id: r.konten_a_id,
        status: r.status,
        alasan: r.alasan,
        requester_nama: r.requester_nama,
        konten_a: { id: r.konten_a_id, label: labels.get(r.konten_a_id) ?? '', jam_lama: r.jam_a_lama, jam_baru: r.jam_b_lama },
        konten_b: { id: r.konten_b_id, label: labels.get(r.konten_b_id) ?? '', jam_lama: r.jam_b_lama, jam_baru: r.jam_a_lama },
      }))
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    if (/konten_reschedule.*does not exist/i.test(msg)) return NextResponse.json([]);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// Head Multimedia atau Head Digital Marketing mengajukan pertukaran Jam Tayang dua konten.
export async function POST(req: NextRequest) {
  try {
    const { user_id, konten_a_id, konten_b_id, alasan } = await req.json();
    const user = await getUser(user_id);
    if (!user) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 400 });
    if (!String(alasan ?? '').trim()) return NextResponse.json({ error: 'Alasan Reschedule wajib diisi' }, { status: 400 });
    const [ka, kb] = await Promise.all([getKonten(konten_a_id), getKonten(konten_b_id)]);
    if (!ka || !kb) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });

    const tolak = bolehMengajukanReschedule({
      role: user.role,
      a: keKontenReschedule(ka),
      b: keKontenReschedule(kb),
      adaPendingA: !!(await getRescheduleTerbuka(ka.id)),
      adaPendingB: !!(await getRescheduleTerbuka(kb.id)),
    });
    if (tolak) return NextResponse.json({ error: tolak }, { status: user.role === 'head_dm' || user.role === 'head_multimedia' ? 400 : 403 });

    const now = await simNow();
    const rows = await query<{ id: number }>(
      `INSERT INTO konten_reschedule (konten_a_id, konten_b_id, requester_user_id, requester_role, alasan, status, jam_a_lama, jam_b_lama, diajukan_at)
       VALUES ($1, $2, $3, $4, $5, 'menunggu', $6, $7, $8) RETURNING id`,
      [ka.id, kb.id, user.id, user.role, String(alasan).trim(), ka.jam_tayang!.toISOString(), kb.jam_tayang!.toISOString(), now.toISOString()]
    );
    return NextResponse.json({ ok: true, reschedule_id: rows[0].id });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
