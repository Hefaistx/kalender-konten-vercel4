import { NextResponse } from 'next/server';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Pool } from '@neondatabase/serverless';

// Migrasi tambahan Service Level (idempoten). Tidak menghapus data; lihat lib/migrate-sla.sql.
export const maxDuration = 60;

export async function GET() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const sql = readFileSync(join(process.cwd(), 'lib/migrate-sla.sql'), 'utf-8');
    const statements = sql
      .replace(/--[^\n]*/g, '') // buang komentar sebelum dipecah
      .split(';')
      .map(s => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await pool.query(stmt);
    }
    return NextResponse.json({ ok: true, message: 'Migrasi Service Level berhasil.', statements: statements.length });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  } finally {
    await pool.end();
  }
}
