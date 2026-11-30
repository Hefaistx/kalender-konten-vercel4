import { describe, it, expect } from 'vitest';
import { tampilAjukanPause, tampilResume, tampilAjukanReschedule, tampilKeputusanPause, tampilKeputusanReschedule, type KontenAksi } from './konten-aksi';

const konten = (o: Partial<KontenAksi> = {}): KontenAksi => ({
  workflow_status: 'on_progress',
  kategori: 'sosmed',
  plotted_at: '2026-11-24T02:00:00Z',
  jam_tayang: '2026-11-27T05:00:00Z',
  sedang_pause: false,
  pause_terbuka: false,
  reschedule_terbuka: false,
  ...o,
});

describe('tampilAjukanPause', () => {
  it('tampil untuk PIC saat produksi atau revisi', () => {
    expect(tampilAjukanPause(konten(), true)).toBe(true);
    expect(tampilAjukanPause(konten({ workflow_status: 'rejected_head_dm' }), true)).toBe(true);
  });

  it('tidak tampil untuk selain PIC', () => {
    expect(tampilAjukanPause(konten(), false)).toBe(false);
  });

  it('tidak tampil bila sedang dijeda atau masih menunggu persetujuan', () => {
    expect(tampilAjukanPause(konten({ sedang_pause: true }), true)).toBe(false);
    expect(tampilAjukanPause(konten({ pause_terbuka: true }), true)).toBe(false);
  });

  it('tidak tampil di luar produksi atau tanpa plotting (Non-Sosmed)', () => {
    expect(tampilAjukanPause(konten({ workflow_status: 'to_do' }), true)).toBe(false);
    expect(tampilAjukanPause(konten({ workflow_status: 'pending_head_dm' }), true)).toBe(false);
    expect(tampilAjukanPause(konten({ kategori: 'non_sosmed', plotted_at: null }), true)).toBe(false);
  });
});

describe('tampilResume', () => {
  it('hanya untuk PIC pada konten yang sedang dijeda', () => {
    expect(tampilResume(konten({ sedang_pause: true }), true)).toBe(true);
    expect(tampilResume(konten({ sedang_pause: true }), false)).toBe(false);
    expect(tampilResume(konten(), true)).toBe(false);
  });
});

describe('tampilAjukanReschedule', () => {
  const belumMulai = konten({ workflow_status: 'to_do' });

  it('tampil untuk kedua Head pada konten yang belum Mulai', () => {
    expect(tampilAjukanReschedule(belumMulai, 'head_multimedia')).toBe(true);
    expect(tampilAjukanReschedule(belumMulai, 'head_dm')).toBe(true);
    expect(tampilAjukanReschedule(konten({ workflow_status: 'menunggu_plotting', plotted_at: null }), 'head_dm')).toBe(true);
  });

  it('tidak tampil untuk role lain', () => {
    expect(tampilAjukanReschedule(belumMulai, 'manager_smbd')).toBe(false);
    expect(tampilAjukanReschedule(belumMulai, 'tim_multimedia')).toBe(false);
  });

  it('tidak tampil bila sudah Mulai, Non-Sosmed, tanpa Jam Tayang, atau masih ada Reschedule menunggu', () => {
    expect(tampilAjukanReschedule(konten(), 'head_dm')).toBe(false);
    expect(tampilAjukanReschedule(konten({ workflow_status: 'to_do', kategori: 'non_sosmed' }), 'head_dm')).toBe(false);
    expect(tampilAjukanReschedule(konten({ workflow_status: 'to_do', jam_tayang: null }), 'head_dm')).toBe(false);
    expect(tampilAjukanReschedule(konten({ workflow_status: 'to_do', reschedule_terbuka: true }), 'head_dm')).toBe(false);
  });
});

describe('tombol keputusan di detail konten', () => {
  it('Pause: Head Multimedia memutuskan tahap pertama, Manager BDSM tahap kedua', () => {
    expect(tampilKeputusanPause('pending_head_multimedia', 'head_multimedia')).toBe(true);
    expect(tampilKeputusanPause('pending_manager_smbd', 'manager_smbd')).toBe(true);
    expect(tampilKeputusanPause('pending_head_multimedia', 'manager_smbd')).toBe(false);
    expect(tampilKeputusanPause('pending_manager_smbd', 'head_multimedia')).toBe(false);
  });

  it('Pause: tidak ada tombol untuk role lain atau bila tidak ada permintaan menunggu', () => {
    expect(tampilKeputusanPause('pending_head_multimedia', 'tim_multimedia')).toBe(false);
    expect(tampilKeputusanPause(undefined, 'head_multimedia')).toBe(false);
    expect(tampilKeputusanPause('disetujui', 'manager_smbd')).toBe(false);
  });

  it('Reschedule: hanya Manager BDSM, selama masih ada permintaan menunggu', () => {
    expect(tampilKeputusanReschedule(true, 'manager_smbd')).toBe(true);
    expect(tampilKeputusanReschedule(true, 'head_dm')).toBe(false);
    expect(tampilKeputusanReschedule(false, 'manager_smbd')).toBe(false);
  });
});
