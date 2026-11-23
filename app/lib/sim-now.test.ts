import { describe, expect, it } from 'vitest';
import { simNowMs, wibDayAsLocal } from './sim-now';

describe('simNowMs', () => {
  it('jam berjalan maju sesuai waktu nyata', () => {
    expect(simNowMs({ simMs: 1000, frozen: false, syncedRealMs: 5000 }, 8000)).toBe(4000);
  });
  it('jam beku tidak bergerak', () => {
    expect(simNowMs({ simMs: 1000, frozen: true, syncedRealMs: 5000 }, 99999)).toBe(1000);
  });
  it('tidak mundur bila jam nyata klien lebih kecil', () => {
    expect(simNowMs({ simMs: 1000, frozen: false, syncedRealMs: 5000 }, 4000)).toBe(1000);
  });
});

describe('wibDayAsLocal', () => {
  it('memakai tanggal WIB, bukan UTC', () => {
    const d = wibDayAsLocal(Date.parse('2026-11-23T18:00:00Z')); // 24 Nov 01:00 WIB
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 10, 24]);
  });
});
