import { describe, expect, it } from 'vitest';
import { KONTEN_EXPORT_HEAD, buildKontenExportRows, type KontenExportRow } from './konten-export';

const base: KontenExportRow = {
  id: 7, tanggal_tayang: '2026-11-20', tanggal_produksi: null, plotted_at: null, bobot: null,
  produksi_durasi_menit: null, produksi_rencana: null, tahap_aktif: null, jam_tayang: null,
  workflow_status: 'done', pic_name: null, platform_nama: 'Instagram', jenis_konten_nama: 'Reels Video',
  tipe_konten_nama: 'Video', akun_nama: 'Akun A', tipe_lokasi: 'global', lokasi_kota: null,
  properti_nama: null, materi: 'Promo', target_insight_nama: null,
};

describe('buildKontenExportRows', () => {
  it('menghasilkan nol baris untuk filter kosong (hanya header di file)', () => {
    expect(buildKontenExportRows([], null)).toEqual([]);
  });
  it('setiap baris selebar header dan bernomor urut', () => {
    const out = buildKontenExportRows([base, { ...base, id: 8 }], null);
    expect(out).toHaveLength(2);
    out.forEach(r => expect(r).toHaveLength(KONTEN_EXPORT_HEAD.length));
    expect(out.map(r => r[0])).toEqual([1, 2]);
  });
  it('memetakan kolom tampil: materi, platform, lokasi, status, sisa waktu', () => {
    const [r] = buildKontenExportRows([base], null);
    expect(r[2]).toBe('Promo');
    expect(r[5]).toBe('Instagram - Global');
    expect(r[12]).toBe('Global');
    expect(r[14]).toBe('Done');
    expect(r[11]).toBe('-');
    expect(r[9]).toBe('-');
  });
});
