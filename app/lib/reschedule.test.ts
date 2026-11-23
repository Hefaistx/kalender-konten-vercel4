import { describe, expect, it } from 'vitest';
import { toWib } from './sla';
import {
  alasanTerkunciReschedule,
  bolehMengajukanReschedule,
  keputusanReplan,
  kontenBolehReschedule,
  notifikasiReschedule,
  statusSetelahKeputusan,
  tukarJamTayang,
  validasiTukarJamTayang,
  type KontenReschedule,
} from './reschedule';

const NOW = toWib('2026-11-23', '10:00');
const tayang = (tgl: string, hhmm: string) => toWib(tgl, hhmm);

const konten = (o: Partial<KontenReschedule> = {}): KontenReschedule => ({
  id: 1, judul: 'A', kategori: 'sosmed', status: 'to_do', jamTayang: tayang('2026-11-24', '12:00'), mulaiAt: null, ...o,
});
const A = konten({ id: 1, jamTayang: tayang('2026-11-24', '12:00') });
const B = konten({ id: 2, judul: 'B', jamTayang: tayang('2026-11-24', '15:00') });

describe('Reschedule: kelayakan konten', () => {
  it('konten Sosmed berjam tayang yang belum Mulai layak', () => {
    expect(kontenBolehReschedule(A)).toBeNull();
    expect(kontenBolehReschedule(konten({ status: 'menunggu_plotting' }))).toBeNull();
  });
  it('Non-Sosmed ditolak', () => {
    expect(kontenBolehReschedule(konten({ kategori: 'non_sosmed' }))).toMatch(/Non-Sosmed/);
  });
  it('konten yang sudah Mulai ditolak (status atau mulai_at)', () => {
    expect(kontenBolehReschedule(konten({ status: 'on_progress' }))).toMatch(/sudah Mulai/);
    expect(kontenBolehReschedule(konten({ mulaiAt: NOW }))).toMatch(/sudah Mulai/);
  });
  it('konten cancelled ditolak', () => {
    expect(kontenBolehReschedule(konten({ status: 'cancelled' }))).toMatch(/dibatalkan/);
  });
  it('konten tanpa Jam Tayang ditolak', () => {
    expect(kontenBolehReschedule(konten({ status: 'belum_ada_jam_tayang', jamTayang: null }))).toMatch(/Jam Tayang/);
  });
});

describe('Reschedule: boleh diajukan', () => {
  const base = { role: 'head_dm', a: A, b: B, adaPendingA: false, adaPendingB: false };
  it('Head Digital Marketing dan Head Multimedia boleh', () => {
    expect(bolehMengajukanReschedule(base)).toBeNull();
    expect(bolehMengajukanReschedule({ ...base, role: 'head_multimedia' })).toBeNull();
  });
  it('peran lain ditolak', () => {
    expect(bolehMengajukanReschedule({ ...base, role: 'tim_multimedia' })).toMatch(/Head/);
    expect(bolehMengajukanReschedule({ ...base, role: 'manager_smbd' })).toMatch(/Head/);
  });
  it('dua konten harus berbeda', () => {
    expect(bolehMengajukanReschedule({ ...base, b: A })).toMatch(/dua konten berbeda/);
  });
  it('salah satu sudah Mulai ditolak dengan menyebut konten', () => {
    expect(bolehMengajukanReschedule({ ...base, b: konten({ id: 2, judul: 'B', status: 'on_progress' }) })).toMatch(/B.*sudah Mulai/);
    expect(bolehMengajukanReschedule({ ...base, a: konten({ id: 1, judul: 'A', mulaiAt: NOW }) })).toMatch(/A.*sudah Mulai/);
  });
  it('salah satu sudah dalam Reschedule pending ditolak', () => {
    expect(bolehMengajukanReschedule({ ...base, adaPendingA: true })).toMatch(/A.*Reschedule/);
    expect(bolehMengajukanReschedule({ ...base, adaPendingB: true })).toMatch(/B.*Reschedule/);
  });
});

describe('Reschedule: kunci selama pending', () => {
  it('tanpa pending tidak ada kunci', () => {
    expect(alasanTerkunciReschedule(false, 'Mulai')).toBeNull();
  });
  it('pending mengunci dengan pesan yang menyebut aksinya', () => {
    expect(alasanTerkunciReschedule(true, 'Mulai')).toMatch(/Mulai.*Reschedule/);
    expect(alasanTerkunciReschedule(true, 'Jam Tayang')).toMatch(/Jam Tayang.*Reschedule/);
  });
});

describe('Reschedule: tukar Jam Tayang', () => {
  it('A dan B saling bertukar, Tanggal Tayang mengikuti', () => {
    const x = tukarJamTayang(
      konten({ id: 1, jamTayang: tayang('2026-11-24', '12:00') }),
      konten({ id: 2, jamTayang: tayang('2026-11-26', '15:00') })
    );
    expect(x.a.jamTayang.getTime()).toBe(tayang('2026-11-26', '15:00').getTime());
    expect(x.b.jamTayang.getTime()).toBe(tayang('2026-11-24', '12:00').getTime());
    expect(x.a.tanggalTayang).toBe('2026-11-26');
    expect(x.b.tanggalTayang).toBe('2026-11-24');
  });
});

describe('Reschedule: validasi hasil tukar lewat aturan Jam Tayang', () => {
  const dasar = { a: A, b: B, now: NOW, waktuUnggah: 15, lainnya: [] };
  it('hasil tukar yang wajar valid', () => {
    expect(validasiTukarJamTayang(dasar)).toBeNull();
  });
  it('jarak ke konten lain kurang dari Waktu Unggah ditolak', () => {
    const lain = [{ id: 9, label: 'C', jamTayang: tayang('2026-11-24', '15:05'), status: 'to_do' }];
    expect(validasiTukarJamTayang({ ...dasar, lainnya: lain })).toMatch(/bentrok/);
  });
  it('A dan B sendiri di daftar lainnya diabaikan (hanya bertukar)', () => {
    const lain = [
      { id: 1, label: 'A', jamTayang: A.jamTayang, status: 'to_do' },
      { id: 2, label: 'B', jamTayang: B.jamTayang, status: 'to_do' },
    ];
    expect(validasiTukarJamTayang({ ...dasar, lainnya: lain })).toBeNull();
  });
  it('tanggal tayang hasil tukar harus besok atau lebih', () => {
    const hariIni = konten({ id: 2, jamTayang: tayang('2026-11-23', '15:00') });
    expect(validasiTukarJamTayang({ ...dasar, b: hariIni })).toMatch(/minimal besok/);
  });
});

describe('Reschedule: keputusan Manager dan hasil re-plan', () => {
  it('setuju -> disetujui, tolak -> ditolak', () => {
    expect(statusSetelahKeputusan('approve')).toBe('disetujui');
    expect(statusSetelahKeputusan('reject')).toBe('ditolak');
  });
  it('plot masih valid tetap dipertahankan', () => {
    expect(keputusanReplan({ status: 'to_do', planErrors: [], picErrors: [] })).toBe('pertahankan');
  });
  it('plot tidak valid setelah tukar kembali ke plotting', () => {
    expect(keputusanReplan({ status: 'to_do', planErrors: ['x'], picErrors: [] })).toBe('plot_ulang');
  });
  it('bentrok PIC memblokir -> kembali ke plotting', () => {
    expect(keputusanReplan({ status: 'to_do', planErrors: [], picErrors: ['bentrok'] })).toBe('plot_ulang');
  });
  it('konten yang masih menunggu plotting tidak berubah statusnya', () => {
    expect(keputusanReplan({ status: 'menunggu_plotting', planErrors: [], picErrors: [] })).toBe('belum_diplot');
  });
});

describe('Reschedule: notifikasi', () => {
  const item = (o = {}) => ({
    id: 5, kontenAId: 1, kontenBId: 2, judulA: 'A', judulB: 'B', status: 'menunggu' as const, alasan: 'Permintaan klien',
    requesterUserId: 6, requesterRole: 'head_dm', requesterNama: 'Saskia', diputuskanAt: null as Date | null, approverNama: null as string | null,
    alasanKeputusan: null as string | null, ...o,
  });
  const n = (userId: number, role: string, items = [item()]) => notifikasiReschedule({ userId, role, items, now: NOW });

  it('Head yang tidak mengajukan dan Manager BDSM dapat notifikasi saat pending', () => {
    expect(n(5, 'head_multimedia')).toHaveLength(1);
    expect(n(4, 'manager_smbd')).toHaveLength(1);
  });
  it('pengaju tidak dapat notifikasi masuk, staff tidak dapat apa pun', () => {
    expect(n(6, 'head_dm')).toHaveLength(0);
    expect(n(1, 'tim_multimedia')).toHaveLength(0);
  });
  it('Head lain dihitung dari peran pengaju (Head Multimedia mengajukan -> Head DM diberi tahu)', () => {
    const it2 = item({ requesterRole: 'head_multimedia', requesterUserId: 5 });
    expect(n(6, 'head_dm', [it2])).toHaveLength(1);
    expect(n(5, 'head_multimedia', [it2])).toHaveLength(0);
  });
  it('pengaju mendapat hasil pada hari keputusan', () => {
    const ok = item({ status: 'disetujui', diputuskanAt: NOW, approverNama: 'Fadli' });
    const tolak = item({ status: 'ditolak', diputuskanAt: NOW, approverNama: 'Fadli', alasanKeputusan: 'tidak sesuai' });
    expect(n(6, 'head_dm', [ok])[0].title).toMatch(/disetujui/);
    expect(n(6, 'head_dm', [tolak])[0].detail).toMatch(/tidak sesuai/);
    expect(n(5, 'head_multimedia', [ok])).toHaveLength(0);
  });
  it('hasil hari sebelumnya tidak tampil lagi', () => {
    const lama = item({ status: 'disetujui', diputuskanAt: toWib('2026-11-22', '10:00') });
    expect(n(6, 'head_dm', [lama])).toHaveLength(0);
  });
});
