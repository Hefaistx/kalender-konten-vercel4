import { describe, expect, it } from 'vitest';
import {
  addMinutes,
  approvalBentrokWarnings,
  picBentrokErrors,
  approvalBatas,
  cekJamTayangBesok,
  cekJarakJamTayang,
  cekTanggalTayang,
  cekTanggalNonSosmed,
  punyaSla,
  normKategori,
  statusAwalKonten,
  statusSetelahApprovalAkhir,
  type JamTayangLain,
  computePlan,
  projectTayang,
  statusSla,
  statusTayangKonten,
  toWib,
  unggahBatas,
  wibHHmm,
  type Durasi,
  type TahapRow,
} from './sla';

const durasi: Durasi = { produksi: 120, head_multimedia: 30, head_dm: 30, manager_smbd: 30, unggah: 15 };
const at = (hhmm: string, tgl = '2026-12-01') => toWib(tgl, hhmm);
const jam = (d: Date) => wibHHmm(d);

describe('rencana: hitung mundur dari Jam Mulai Approval Manager', () => {
  const plan = computePlan({
    tanggalProduksi: '2026-12-01',
    jamManager: '12:00',
    jamTayang: at('15:00', '2026-12-02'),
    durasi,
    now: at('08:00'),
  });
  const by = (t: string) => plan.tahap.find(x => x.tahap === t)!;

  it('menyusun tahap mundur dari jam Manager', () => {
    expect(plan.errors).toEqual([]);
    expect(plan.warnings).toEqual([]);
    expect([jam(by('manager_smbd').mulai), jam(by('manager_smbd').selesai)]).toEqual(['12:00', '12:30']);
    expect([jam(by('head_dm').mulai), jam(by('head_dm').selesai)]).toEqual(['11:30', '12:00']);
    expect([jam(by('head_multimedia').mulai), jam(by('head_multimedia').selesai)]).toEqual(['11:00', '11:30']);
    expect([jam(by('produksi').mulai), jam(by('produksi').selesai)]).toEqual(['09:00', '11:00']);
  });

  it('jadwal upload dihitung mundur dari jam tayang', () => {
    expect([jam(by('unggah').mulai), jam(by('unggah').selesai)]).toEqual(['14:45', '15:00']);
  });

  it('menolak jam Manager yang membuat produksi mulai sebelum jam kerja', () => {
    const r = computePlan({ tanggalProduksi: '2026-12-01', jamManager: '09:00', jamTayang: at('15:00'), durasi, now: at('07:00') });
    expect(r.errors.some(e => e.includes('lebih awal dari 08:00'))).toBe(true);
  });

  it('jam Manager paling lambat 14:15 untuk tayang 15:00 dan upload 15 menit', () => {
    const pas = computePlan({ tanggalProduksi: '2026-12-01', jamManager: '14:15', jamTayang: at('15:00'), durasi, now: at('08:00') });
    expect(pas.errors.some(e => e.includes('Jam Manager'))).toBe(false);
    const telat = computePlan({ tanggalProduksi: '2026-12-01', jamManager: '14:16', jamTayang: at('15:00'), durasi, now: at('08:00') });
    expect(telat.errors.some(e => e.includes('Jam Manager paling lambat 14:15'))).toBe(true);
  });

  it('now menentukan error batas produksi lewat dan warning mulai produksi', () => {
    const lewat = computePlan({ tanggalProduksi: '2026-12-01', jamManager: '12:00', jamTayang: at('15:00'), durasi, now: at('11:00') });
    expect(lewat.errors.some(e => e.includes('sudah lewat dari waktu sekarang'))).toBe(true);
    const sebagian = computePlan({ tanggalProduksi: '2026-12-01', jamManager: '12:00', jamTayang: at('15:00', '2026-12-02'), durasi, now: at('10:00') });
    expect(sebagian.errors).toEqual([]);
    expect(sebagian.warnings.some(w => w.includes('09:00 sudah lewat'))).toBe(true);
  });

  it('menolak tanggal produksi yang sudah lewat menurut now', () => {
    const r = computePlan({ tanggalProduksi: '2026-12-01', jamManager: '12:00', jamTayang: at('15:00'), durasi, now: at('08:00', '2026-12-02') });
    expect(r.errors.some(e => e.includes('sudah lewat (hari ini 2026-12-02)'))).toBe(true);
  });

  it('input tidak lengkap menghasilkan error tanpa tahap', () => {
    const r = computePlan({ tanggalProduksi: '', jamManager: '', jamTayang: at('15:00'), durasi, now: at('08:00') });
    expect(r.tahap).toEqual([]);
    expect(r.errors).toHaveLength(2);
  });
});

describe('batas approval dan upload tiap tahap', () => {
  it('approval: batas = jam mulai + durasi', () => {
    expect(jam(approvalBatas({ tersedia: at('10:00'), durasi: 30, siklusPertama: false }))).toBe('10:30');
  });

  it('approval siklus pertama tidak mulai lebih awal dari mulai rencana', () => {
    const a = { tersedia: at('10:00'), rencanaMulai: at('11:30'), durasi: 30 };
    expect(jam(approvalBatas({ ...a, siklusPertama: true }))).toBe('12:00');
    expect(jam(approvalBatas({ ...a, siklusPertama: false }))).toBe('10:30');
  });

  it('approval: rencana yang sudah lewat tidak menggeser jam mulai', () => {
    expect(jam(approvalBatas({ tersedia: at('12:00'), rencanaMulai: at('11:00'), durasi: 30, siklusPertama: true }))).toBe('12:30');
  });

  it('upload: batas = jam tayang bila tersedia sebelum (jam tayang - durasi)', () => {
    expect(jam(unggahBatas({ tersedia: at('13:00'), jamTayang: at('15:00'), durasi: 15 }))).toBe('15:00');
  });

  it('upload: tersedia setelah (jam tayang - durasi) maka batas = tersedia + durasi', () => {
    expect(jam(unggahBatas({ tersedia: at('14:50'), jamTayang: at('15:00'), durasi: 15 }))).toBe('15:05');
  });
});

describe('Status SLA tahap', () => {
  const batas = at('12:00');
  it('selesai sebelum batas On-time', () => {
    expect(statusSla(at('11:59'), batas)).toEqual({ hasil: 'on_time', overMenit: 0 });
  });
  it('selesai tepat di batas On-time', () => {
    expect(statusSla(batas, batas)).toEqual({ hasil: 'on_time', overMenit: 0 });
  });
  it('satu menit setelah batas Over', () => {
    expect(statusSla(addMinutes(batas, 1), batas)).toEqual({ hasil: 'over', overMenit: 1 });
  });
  it('kelebihan waktu dibulatkan ke atas ke menit', () => {
    expect(statusSla(new Date(batas.getTime() + 1000), batas)).toEqual({ hasil: 'over', overMenit: 1 });
  });
  it('tanpa batas selalu On-time', () => {
    expect(statusSla(batas, null).hasil).toBe('on_time');
  });
});

describe('Status SLA konten (status tayang)', () => {
  const jamTayang = at('15:00');
  const base = { jamTayang, kelebihanTayangMenit: null, melewatiJamTayang: false };

  it('selesai tepat jam tayang On-time (kelebihan 0)', () => {
    expect(statusTayangKonten({ ...base, now: at('15:30'), workflowStatus: 'done', kelebihanTayangMenit: 0 })).toBe('tepat_waktu');
  });
  it('selesai satu menit setelah jam tayang Over', () => {
    expect(statusTayangKonten({ ...base, now: at('15:30'), workflowStatus: 'done', kelebihanTayangMenit: 1 })).toBe('terlambat');
  });
  it('belum selesai: tepat jam tayang masih berjalan, semenit setelahnya Over', () => {
    expect(statusTayangKonten({ ...base, now: at('15:00'), workflowStatus: 'waiting_publish' })).toBe('berjalan');
    expect(statusTayangKonten({ ...base, now: at('15:01'), workflowStatus: 'waiting_publish' })).toBe('terlambat');
  });
  it('proyeksi melewati jam tayang menjadi diperkirakan terlambat', () => {
    expect(statusTayangKonten({ ...base, now: at('13:00'), workflowStatus: 'pending_manager_smbd', melewatiJamTayang: true })).toBe('diperkirakan_terlambat');
  });
});

describe('proyeksi tayang', () => {
  const row = (r: Partial<TahapRow> & Pick<TahapRow, 'tahap'>): TahapRow => ({
    attempt: 1, durasi_menit: 30, rencana_mulai: null, rencana_selesai: null, tersedia_at: null, batas_at: null, selesai_at: null, ...r,
  });

  it('konten selesai atau batal tidak diproyeksikan', () => {
    for (const status of ['done', 'cancelled', 'taken_down']) {
      expect(projectTayang({ now: at('10:00'), jamTayang: at('15:00'), status, attempt: 1, rows: [] })).toBeNull();
    }
  });

  it('belum diplot tidak diproyeksikan', () => {
    expect(projectTayang({ now: at('10:00'), jamTayang: at('15:00'), status: 'draft', attempt: 1, rows: [] })).toBeNull();
  });

  it('menunggu approval Manager: selesai di batas, tayang tepat waktu', () => {
    const p = projectTayang({
      now: at('12:10'), jamTayang: at('15:00'), status: 'pending_manager_smbd', attempt: 1,
      rows: [
        row({ tahap: 'manager_smbd', tersedia_at: at('12:00'), batas_at: at('12:30'), rencana_mulai: at('12:00') }),
        row({ tahap: 'unggah', durasi_menit: 15, rencana_mulai: at('14:45') }),
      ],
    })!;
    expect(jam(p.stages[0].selesai)).toBe('12:30');
    expect(jam(p.selesaiUnggah)).toBe('15:00');
    expect(p.kelebihanMenit).toBe(0);
    expect(p.melewatiJamTayang).toBe(false);
  });

  it('batas Manager sudah lewat: proyeksi memakai now, upload melewati jam tayang', () => {
    const p = projectTayang({
      now: at('14:50'), jamTayang: at('15:00'), status: 'pending_manager_smbd', attempt: 1,
      rows: [
        row({ tahap: 'manager_smbd', tersedia_at: at('12:00'), batas_at: at('12:30') }),
        row({ tahap: 'unggah', durasi_menit: 15 }),
      ],
    })!;
    expect(jam(p.selesaiUnggah)).toBe('15:05');
    expect(p.kelebihanMenit).toBe(5);
    expect(p.melewatiJamTayang).toBe(true);
  });

  it('menunggu publikasi: selesai tepat jam tayang tidak melewati, semenit lebih Over', () => {
    const up = row({ tahap: 'unggah', durasi_menit: 15, tersedia_at: at('13:00'), rencana_mulai: at('14:45') });
    const tepat = projectTayang({ now: at('14:45'), jamTayang: at('15:00'), status: 'waiting_publish', attempt: 1, rows: [up] })!;
    expect(tepat.kelebihanMenit).toBe(0);
    expect(tepat.melewatiJamTayang).toBe(false);
    const telat = projectTayang({ now: at('15:01'), jamTayang: at('15:00'), status: 'waiting_publish', attempt: 1, rows: [up] })!;
    expect(telat.kelebihanMenit).toBe(1);
    expect(telat.melewatiJamTayang).toBe(true);
  });
});

describe('aturan Jam Tayang', () => {
  const now = toWib('2026-12-01', '16:30');

  it('tanggal hari ini ditolak, besok diterima', () => {
    expect(cekTanggalTayang('2026-12-01', now)).toMatch(/minimal besok/i);
    expect(cekTanggalTayang('2026-11-30', now)).toMatch(/minimal besok/i);
    expect(cekTanggalTayang('2026-12-02', now)).toBeNull();
  });

  it('jam tayang hari ini ditolak pada jam berapa pun, besok 00:00 diterima', () => {
    expect(cekJamTayangBesok(toWib('2026-12-01', '23:59'), now)).toMatch(/minimal besok/i);
    expect(cekJamTayangBesok(toWib('2026-12-01', '17:00'), now)).toMatch(/minimal besok/i);
    expect(cekJamTayangBesok(toWib('2026-12-02', '00:00'), now)).toBeNull();
  });

  it('besok dihitung menurut tanggal WIB, bukan UTC', () => {
    const malam = toWib('2026-12-01', '23:30');
    expect(cekTanggalTayang('2026-12-02', malam)).toBeNull();
    expect(cekTanggalTayang('2026-12-01', malam)).not.toBeNull();
  });

  describe('jarak antar Jam Tayang', () => {
    const lain = [{ id: 7, label: 'VR-1207', jamTayang: toWib('2026-12-05', '14:00'), status: 'to_do' }];
    const cek = (hhmm: string, unggah = 15, daftar: JamTayangLain[] = lain) =>
      cekJarakJamTayang({ jamTayang: toWib('2026-12-05', hhmm), waktuUnggah: unggah, lainnya: daftar });

    it('tepat satu Waktu Unggah diizinkan', () => {
      expect(cek('13:45')).toBeNull();
      expect(cek('14:15')).toBeNull();
    });
    it('satu menit lebih dekat ditolak dan menyebut konten', () => {
      expect(cek('13:46')).toContain('VR-1207');
      expect(cek('14:14')).toContain('VR-1207');
    });
    it('menit yang sama ditolak', () => {
      expect(cek('14:00')).toContain('VR-1207');
    });
    it('mengubah Waktu Unggah di master mengubah jarak', () => {
      expect(cek('13:40', 15)).toBeNull();
      expect(cek('13:40', 30)).toContain('VR-1207');
      expect(cek('13:30', 30)).toBeNull();
    });
    it('konten cancelled diabaikan', () => {
      expect(cek('14:00', 15, [{ ...lain[0], status: 'cancelled' }])).toBeNull();
    });
    it('konten Non-Sosmed diabaikan bila kategorinya ada', () => {
      expect(cek('14:00', 15, [{ ...lain[0], kategori: 'non_sosmed' }])).toBeNull();
      expect(cek('14:00', 15, [{ ...lain[0], kategori: 'sosmed' }])).toContain('VR-1207');
    });
    it('konten tanpa jam tayang diabaikan', () => {
      expect(cek('14:00', 15, [{ ...lain[0], jamTayang: null }])).toBeNull();
    });
  });
});

describe('aturan plotting: Tanggal Produksi', () => {
  const plan = (tanggalProduksi: string, jamManager: string, now = at('07:00', '2026-11-30')) =>
    computePlan({ tanggalProduksi, jamManager, jamTayang: at('15:00', '2026-12-02'), durasi, now });

  it('tanggal produksi sama dengan tanggal Jam Tayang ditolak', () => {
    expect(plan('2026-12-02', '12:00').errors.some(e => e.includes('harus lebih awal dari tanggal tayang'))).toBe(true);
  });
  it('tanggal produksi setelah tanggal Jam Tayang ditolak', () => {
    expect(plan('2026-12-03', '12:00').errors.some(e => e.includes('harus lebih awal dari tanggal tayang'))).toBe(true);
  });
  it('sehari sebelum tanggal Jam Tayang diperbolehkan', () => {
    expect(plan('2026-12-01', '12:00').errors).toEqual([]);
  });
  it('tanggal produksi hari ini diperbolehkan, kemarin ditolak', () => {
    expect(plan('2026-11-30', '12:00').errors).toEqual([]);
    expect(plan('2026-11-29', '12:00').errors.some(e => e.includes('sudah lewat'))).toBe(true);
  });
});

describe('aturan plotting: jam kerja', () => {
  const plan = (jamManager: string) =>
    computePlan({ tanggalProduksi: '2026-12-01', jamManager, jamTayang: at('23:00', '2026-12-02'), durasi, now: at('07:00', '2026-11-30') });

  it('Jam Mulai Produksi 07:59 ditolak, 08:00 diperbolehkan', () => {
    expect(plan('10:59').errors.some(e => e.includes('lebih awal dari 08:00'))).toBe(true);
    expect(plan('11:00').errors).toEqual([]);
  });
  it('selesai melewati 16:00 hanya peringatan dan tetap bisa disimpan', () => {
    const r = plan('16:00');
    expect(r.errors).toEqual([]);
    expect(r.warnings.some(w => w.includes('melewati jam kerja 16:00'))).toBe(true);
  });
  it('selesai tepat 16:00 tanpa peringatan, semenit lebih memperingatkan', () => {
    expect(plan('15:30').warnings).toEqual([]);
    expect(plan('15:31').warnings.some(w => w.includes('melewati jam kerja'))).toBe(true);
  });
});

describe('aturan plotting: bentrok jadwal', () => {
  const prod = { mulai: at('12:00'), selesai: at('14:00') };
  const lain = (mulai: string, selesai: string) => [{ judul: 'Konten C', picNama: 'X', jenis: 'produksi' as const, mulai: at(mulai), selesai: at(selesai) }];

  it('jendela produksi PIC yang beririsan 1 menit ditolak dan menyebut konten lain', () => {
    const e = picBentrokErrors(prod, lain('09:00', '12:01'));
    expect(e).toHaveLength(1);
    expect(e[0]).toContain('Konten C');
  });
  it('jendela yang bersentuhan (selesai = mulai) diperbolehkan', () => {
    expect(picBentrokErrors(prod, lain('09:00', '12:00'))).toEqual([]);
    expect(picBentrokErrors(prod, lain('14:00', '16:00'))).toEqual([]);
  });
  it('approval beririsan hanya peringatan', () => {
    const t = { tahap: 'manager_smbd' as const, durasi: 30, mulai: at('12:00'), selesai: at('12:30') };
    const w = approvalBentrokWarnings(t, lain('12:29', '13:00'));
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('Konten C');
    expect(approvalBentrokWarnings(t, lain('12:30', '13:00'))).toEqual([]);
  });
});

describe('Kategori Konten Non-Sosmed', () => {
  const now = toWib('2026-12-01', '10:00');
  it('Tanggal Produksi sama dengan Tanggal Target diizinkan', () => {
    expect(cekTanggalNonSosmed({ tanggalProduksi: '2026-12-05', tanggalTarget: '2026-12-05', now })).toBeNull();
  });
  it('Tanggal Produksi sebelum Tanggal Target diizinkan, hari ini diizinkan', () => {
    expect(cekTanggalNonSosmed({ tanggalProduksi: '2026-12-01', tanggalTarget: '2026-12-02', now })).toBeNull();
  });
  it('Tanggal Produksi setelah Tanggal Target ditolak', () => {
    expect(cekTanggalNonSosmed({ tanggalProduksi: '2026-12-06', tanggalTarget: '2026-12-05', now })).toContain('Tanggal Target');
  });
  it('Tanggal Produksi kemarin ditolak', () => {
    expect(cekTanggalNonSosmed({ tanggalProduksi: '2026-11-30', tanggalTarget: '2026-12-05', now })).toContain('sebelum hari ini');
  });
  it('Tanggal Target opsional', () => {
    expect(cekTanggalNonSosmed({ tanggalProduksi: '2026-12-09', tanggalTarget: null, now })).toBeNull();
    expect(cekTanggalNonSosmed({ tanggalProduksi: '2026-12-09', now })).toBeNull();
  });
  it('Tanggal Produksi wajib', () => {
    expect(cekTanggalNonSosmed({ tanggalProduksi: '', now })).toContain('wajib');
  });
  it('memakai tanggal WIB: 00:30 WIB sudah hari berikutnya', () => {
    const lewatTengah = toWib('2026-12-02', '00:30');
    expect(cekTanggalNonSosmed({ tanggalProduksi: '2026-12-01', now: lewatTengah })).toContain('sebelum hari ini');
  });
  it('predikat SLA: hanya Sosmed dan konten lama', () => {
    expect(punyaSla('non_sosmed')).toBe(false);
    expect(punyaSla('sosmed')).toBe(true);
    expect(punyaSla(null)).toBe(true);
    expect(punyaSla(undefined)).toBe(true);
    expect(normKategori('aneh')).toBe('sosmed');
  });
  it('status awal dan status setelah approval Manager BDSM', () => {
    expect(statusAwalKonten('non_sosmed')).toBe('to_do');
    expect(statusAwalKonten('sosmed')).toBe('belum_ada_jam_tayang');
    expect(statusSetelahApprovalAkhir('non_sosmed')).toBe('done');
    expect(statusSetelahApprovalAkhir('sosmed')).toBe('waiting_publish');
  });
});
