import { Pool } from '@neondatabase/serverless';

let pool: Pool | null = null;

function getPool(): Pool {
  if (!pool) pool = new Pool({ connectionString: process.env.DATABASE_URL });
  return pool;
}

type Row = Record<string, unknown>;

export async function query<T = Row>(text: string, params?: unknown[]): Promise<T[]> {
  const result = await getPool().query(text, params);
  return result.rows as T[];
}

export type TxQuery = <T = Row>(text: string, params?: unknown[]) => Promise<T[]>;

/** Jalankan beberapa query dalam satu transaksi; rollback bila callback melempar galat. */
export async function withTransaction<T>(fn: (q: TxQuery) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(async <R = Row>(text: string, params?: unknown[]) => (await client.query(text, params)).rows as R[]);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* koneksi sudah putus */ }
    throw err;
  } finally {
    client.release();
  }
}
