import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';

const SOSMED_STATUSES = ['waiting_publish'];

type LinkInput = { platform_id: number; link: string };

async function applyPlatformLinks(id: string, links: LinkInput[]): Promise<string | null> {
  const attached = await query<{ platform_id: number; nama: string }>(`
    SELECT kplat.platform_id, plat.nama
    FROM konten_platform kplat
    JOIN master_platform plat ON plat.id = kplat.platform_id
    WHERE kplat.konten_id = $1
    ORDER BY plat.nama
  `, [id]);

  if (!attached.length) return 'Konten ini belum punya platform terpasang';

  const linkByPlatform = new Map(links.map(l => [l.platform_id, l.link?.trim()]));
  for (const p of attached) {
    if (!linkByPlatform.get(p.platform_id)) {
      return `Link untuk platform ${p.nama} wajib diisi`;
    }
  }

  for (const p of attached) {
    await query(`UPDATE konten_platform SET link_upload=$1 WHERE konten_id=$2 AND platform_id=$3`,
      [linkByPlatform.get(p.platform_id), id, p.platform_id]);
  }

  return null;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { links, uploader_user_id } = await req.json();

    if (!Array.isArray(links) || links.length === 0) {
      return NextResponse.json({ error: 'Link wajib diisi' }, { status: 400 });
    }
    if (!uploader_user_id) return NextResponse.json({ error: 'User tidak ditemukan' }, { status: 400 });

    const rows = await query(`SELECT workflow_status FROM konten WHERE id=$1`, [id]);
    if (!rows.length) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });
    const status = (rows[0] as { workflow_status: string }).workflow_status;

    if (!SOSMED_STATUSES.includes(status)) {
      return NextResponse.json({ error: 'Status tidak valid untuk upload link publikasi' }, { status: 400 });
    }

    const error = await applyPlatformLinks(id, links);
    if (error) return NextResponse.json({ error }, { status: 400 });

    const attached = await query<{ nama: string; link_upload: string | null }>(`
      SELECT plat.nama, kplat.link_upload
      FROM konten_platform kplat
      JOIN master_platform plat ON plat.id = kplat.platform_id
      WHERE kplat.konten_id = $1
      ORDER BY plat.nama
    `, [id]);
    const summary = attached.map(p => `${p.nama}: ${p.link_upload}`).join('; ');
    const firstLink = attached[0]?.link_upload ?? null;

    await query(
      `INSERT INTO konten_uploads (konten_id, uploader_user_id, tipe, bukti) VALUES ($1,$2,$3,$4)`,
      [id, uploader_user_id, 'sosmed', summary]
    );
    await query(`UPDATE konten SET workflow_status='done', link_konten=$1 WHERE id=$2`, [firstLink, id]);

    return NextResponse.json({ ok: true, new_status: 'done' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { tipe } = await req.json();

    const rows = await query(`SELECT workflow_status FROM konten WHERE id=$1`, [id]);
    if (!rows.length) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });
    const status = (rows[0] as { workflow_status: string }).workflow_status;

    if (tipe !== 'sosmed' || status !== 'done') {
      return NextResponse.json({ error: 'Tidak dapat menghapus upload pada status ini' }, { status: 400 });
    }

    await query(`
      DELETE FROM konten_uploads WHERE id = (
        SELECT id FROM konten_uploads WHERE konten_id=$1 AND tipe=$2 ORDER BY created_at DESC LIMIT 1
      )
    `, [id, tipe]);

    await query(`UPDATE konten SET workflow_status='waiting_publish', link_konten=NULL WHERE id=$1`, [id]);
    return NextResponse.json({ ok: true, new_status: 'waiting_publish' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { links, uploader_user_id } = await req.json();

    if (!Array.isArray(links) || links.length === 0) {
      return NextResponse.json({ error: 'Link wajib diisi' }, { status: 400 });
    }

    const rows = await query(`SELECT workflow_status FROM konten WHERE id=$1`, [id]);
    if (!rows.length) return NextResponse.json({ error: 'Konten tidak ditemukan' }, { status: 404 });
    const status = (rows[0] as { workflow_status: string }).workflow_status;

    if (status !== 'done') {
      return NextResponse.json({ error: 'Tidak dapat mengedit upload pada status ini' }, { status: 400 });
    }

    const error = await applyPlatformLinks(id, links);
    if (error) return NextResponse.json({ error }, { status: 400 });

    const attached = await query<{ nama: string; link_upload: string | null }>(`
      SELECT plat.nama, kplat.link_upload
      FROM konten_platform kplat
      JOIN master_platform plat ON plat.id = kplat.platform_id
      WHERE kplat.konten_id = $1
      ORDER BY plat.nama
    `, [id]);
    const summary = attached.map(p => `${p.nama}: ${p.link_upload}`).join('; ');
    const firstLink = attached[0]?.link_upload ?? null;

    if (uploader_user_id) {
      await query(
        `INSERT INTO konten_uploads (konten_id, uploader_user_id, tipe, bukti) VALUES ($1,$2,$3,$4)`,
        [id, uploader_user_id, 'sosmed', summary]
      );
    }
    await query(`UPDATE konten SET link_konten=$1 WHERE id=$2`, [firstLink, id]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Internal server error';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
