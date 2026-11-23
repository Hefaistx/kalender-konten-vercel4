import { query } from '@/lib/db';

// Jam simulasi: dua mode.
//  - berjalan: waktu nyata + offset (waktu tetap berdetak)
//  - beku: waktu tetap di frozen_at, hanya bergeser lewat tombol (demo yang deterministik)

type ClockRow = { offset_seconds: string | number; frozen_at: Date | string | null };

export type ClockState = { now: Date; frozen: boolean; offsetSeconds: number };

async function readRow(): Promise<ClockRow> {
  const rows = await query<ClockRow>(`SELECT offset_seconds, frozen_at FROM sim_clock WHERE id = 1`);
  if (rows.length) return rows[0];
  await query(`INSERT INTO sim_clock (id, offset_seconds) VALUES (1, 0) ON CONFLICT (id) DO NOTHING`);
  return { offset_seconds: 0, frozen_at: null };
}

export async function clockState(): Promise<ClockState> {
  const row = await readRow();
  const offsetSeconds = Number(row.offset_seconds) || 0;
  if (row.frozen_at) return { now: new Date(row.frozen_at), frozen: true, offsetSeconds };
  return { now: new Date(Date.now() + offsetSeconds * 1000), frozen: false, offsetSeconds };
}

export async function simNow(): Promise<Date> {
  return (await clockState()).now;
}

export async function setClock(opts: { iso: string; freeze: boolean }): Promise<ClockState> {
  const target = new Date(opts.iso);
  if (Number.isNaN(target.getTime())) throw new Error('Waktu tidak valid');
  if (opts.freeze) {
    await query(`UPDATE sim_clock SET frozen_at = $1 WHERE id = 1`, [target.toISOString()]);
  } else {
    const offset = Math.round((target.getTime() - Date.now()) / 1000);
    await query(`UPDATE sim_clock SET frozen_at = NULL, offset_seconds = $1 WHERE id = 1`, [offset]);
  }
  return clockState();
}

export async function advanceClock(minutes: number): Promise<ClockState> {
  const cur = await clockState();
  if (cur.frozen) {
    await query(`UPDATE sim_clock SET frozen_at = $1 WHERE id = 1`, [
      new Date(cur.now.getTime() + minutes * 60_000).toISOString(),
    ]);
  } else {
    await query(`UPDATE sim_clock SET offset_seconds = offset_seconds + $1 WHERE id = 1`, [minutes * 60]);
  }
  return clockState();
}

export async function resetClock(): Promise<ClockState> {
  await query(`UPDATE sim_clock SET offset_seconds = 0, frozen_at = NULL WHERE id = 1`);
  return clockState();
}
