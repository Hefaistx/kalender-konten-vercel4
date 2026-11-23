// Logika murni jam simulasi di sisi klien: dari snapshot server, hitung "sekarang" simulasi.

export type ClockBase = {
  /** Waktu simulasi (ms) saat snapshot diambil. */
  simMs: number;
  /** true bila jam dibekukan: waktu tidak berdetak. */
  frozen: boolean;
  /** Date.now() klien saat snapshot diterima. */
  syncedRealMs: number;
};

export function simNowMs(base: ClockBase, realMs: number): number {
  if (base.frozen) return base.simMs;
  return base.simMs + Math.max(0, realMs - base.syncedRealMs);
}

/** Tanggal kalender WIB dari waktu simulasi, sebagai Date lokal pukul 00:00 (aman dipakai kalender berbasis getFullYear/getMonth/getDate). */
export function wibDayAsLocal(ms: number): Date {
  const w = new Date(ms + 7 * 3600_000);
  return new Date(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate());
}
