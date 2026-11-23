import { NextResponse } from 'next/server';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Pool } from '@neondatabase/serverless';
import { buildDemoSeedSql } from '@/lib/demo-seed';

export const maxDuration = 60;

async function runInit() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const schema = readFileSync(join(process.cwd(), 'lib/schema.sql'), 'utf-8');
    const seed = readFileSync(join(process.cwd(), 'lib/seed.sql'), 'utf-8');
    // Kirim tiap file sebagai satu query (multi-statement), bukan loop per-statement,
    // supaya jumlah round-trip ke DB minimal dan tidak kena function timeout di Vercel.
    await pool.query(schema);
    await pool.query(seed);
    // Data demo untuk semua situasi, dihitung dari waktu reset (jam simulasi diset 12:00 WIB hari ini).
    await pool.query(buildDemoSeedSql(new Date()));
    return NextResponse.json({ ok: true, message: 'Database initialized and seeded (termasuk data demo).' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  } finally {
    await pool.end();
  }
}

export async function GET() {
  return runInit();
}

export async function POST() {
  return runInit();
}
