import { describe, expect, it } from 'vitest';
import { KONTEN_EXPORT_HEAD, buildKontenExportRows, type KontenExportRow } from './konten-export';

const base: KontenExportRow = {
  id: 7, tanggal_tayang: '2026-11-20', tanggal_produksi: null, plotted_at: null, bobot: null,
  produksi_durasi_menit: null, produksi_rencana: null, tahap_aktif: null, jam_tayang: null,
  workflow_status: 'done', pic_name: null, platform_nama: 'Instagram', jenis_konten_nama: 'Reels Video',
  tipe_konten_nama: 'Video', akun_nama: 'Akun A', tipe_lokasi: 'global', lokasi_kota: null,
  properti_nama: null, materi: 'Promo', target_insight_nama: null, jam_manager: null,
};

const kolom = (nama: string) => KONTEN_EXPORT_HEAD.indexOf(nama);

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
    expect(r[kolom('Lokasi')]).toBe('Global');
    expect(r[kolom('Status')]).toBe('Done');
    expect(r[kolom('Sisa Waktu')]).toBe('-');
    expect(r[9]).toBe('-');
  });
  it('Jam Mulai Approval Manager hanya terisi untuk konten yang sudah diplot, dalam WIB', () => {
    const jam_manager = '2026-11-19T06:30:00Z';
    const [belum, sudah] = buildKontenExportRows(
      [{ ...base, jam_manager }, { ...base, jam_manager, plotted_at: '2026-11-18T01:00:00Z' }], null,
    );
    expect(belum[kolom('Jam Mulai Approval Manager')]).toBe('-');
    expect(sudah[kolom('Jam Mulai Approval Manager')]).toBe('19-11-2026 13:30 WIB');
  });
  it('Status SLA memakai label On-time/Over, dan "-" bila belum ada penilaian', () => {
    const out = buildKontenExportRows(
      [{ ...base, status_sla: 'tepat_waktu' }, { ...base, status_sla: 'terlambat' }, base], null,
    );
    expect(out.map(r => r[kolom('Status SLA')])).toEqual(['On-time', 'Over', '-']);
  });
});
