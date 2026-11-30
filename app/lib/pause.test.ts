import { describe, expect, it } from 'vitest';
import { statusSla, toWib } from './sla';
import {
  bolehAjukanPause,
  bolehResume,
  deadlineSetelahResume,
  notifikasiPause,
  pauseBelumDilanjutkan,
  peringatanResumeBentrok,
  produksiStatusSlaDenganPause,
  pausePerPic,
  ringkasPause,
  sisaProduksiSaatDisetujui,
  statusPermintaanPause,
  fmtSisaProduksi,
  waktuAcuanSla,
} from './pause';

const at = (hhmm: string) => toWib('2026-11-24', hhmm);

describe('Pause: aritmetika sisa waktu dan deadline', () => {
  it('contoh kerja: produksi 09:00-12:00, Manager setuju 10:20 -> sisa 100 menit', () => {
    expect(sisaProduksiSaatDisetujui(at('12:00'), at('10:20'))).toBe(100);
  });

  it('resume 14:00 -> deadline produksi 15:40', () => {
    expect(deadlineSetelahResume(at('14:00'), 100).getTime()).toBe(at('15:40').getTime());
  });

  it('sisa negatif bila batas sudah lewat saat disetujui: keterlambatan tidak dihapus', () => {
    expect(sisaProduksiSaatDisetujui(at('12:00'), at('12:30'))).toBe(-30);
  });

  it('telat sebagian menit dibulatkan seperti hitungan Over', () => {
    expect(sisaProduksiSaatDisetujui(at('12:00'), new Date(at('12:30').getTime() + 1000))).toBe(-31);
  });

  it('sudah telat 30 menit, resume 14:00, selesai 14:10 -> Over 40 menit', () => {
    const batasBaru = deadlineSetelahResume(at('14:00'), sisaProduksiSaatDisetujui(at('12:00'), at('12:30')));
    expect(statusSla(at('14:10'), batasBaru)).toEqual({ hasil: 'over', overMenit: 40 });
    expect(statusSla(at('14:00'), batasBaru)).toEqual({ hasil: 'over', overMenit: 30 });
  });

  it('teks sisa waktu: Over bila minus', () => {
    expect(fmtSisaProduksi(100)).toBe('1 jam 40 menit');
    expect(fmtSisaProduksi(0)).toBe('0 menit');
    expect(fmtSisaProduksi(-30)).toBe('Over 30 menit');
  });

  it('selama dijeda, produksi dan revisi dihitung sampai Pause disetujui; tahap lain tetap sampai sekarang', () => {
    expect(waktuAcuanSla('produksi', at('15:00'), at('12:30'))).toEqual(at('12:30'));
    expect(waktuAcuanSla('revisi', at('15:00'), at('12:30').toISOString())).toEqual(at('12:30'));
    expect(waktuAcuanSla('head_dm', at('15:00'), at('12:30'))).toEqual(at('15:00'));
    expect(waktuAcuanSla('produksi', at('15:00'), null)).toEqual(at('15:00'));
  });

  it('waktu menunggu approval tetap dihitung kerja: sisa dibekukan saat Manager setuju, bukan saat diajukan', () => {
    expect(sisaProduksiSaatDisetujui(at('12:00'), at('10:20'))).toBeLessThan(sisaProduksiSaatDisetujui(at('12:00'), at('10:00')));
  });
});

describe('Pause: Status SLA produksi dengan waktu jeda dimaafkan', () => {
  const segmen = [{ mulai: at('10:20'), selesai: at('14:00') }];

  it('selesai 15:40 -> On-time walau lewat 12:00', () => {
    expect(produksiStatusSlaDenganPause({ selesai: at('15:40'), batasAwal: at('12:00'), segmen })).toEqual({ hasil: 'on_time', overMenit: 0 });
  });

  it('selesai 15:41 -> Over 1 menit', () => {
    expect(produksiStatusSlaDenganPause({ selesai: at('15:41'), batasAwal: at('12:00'), segmen })).toEqual({ hasil: 'over', overMenit: 1 });
  });

  it('tanpa pause selesai setelah 12:00 -> Over', () => {
    const r = produksiStatusSlaDenganPause({ selesai: at('12:30'), batasAwal: at('12:00'), segmen: [] });
    expect(r).toEqual({ hasil: 'over', overMenit: 30 });
  });

  it('dua pause: jeda dijumlahkan', () => {
    const dua = [
      { mulai: at('10:00'), selesai: at('10:30') },
      { mulai: at('11:00'), selesai: at('11:30') },
    ];
    expect(produksiStatusSlaDenganPause({ selesai: at('13:00'), batasAwal: at('12:00'), segmen: dua }).hasil).toBe('on_time');
    expect(produksiStatusSlaDenganPause({ selesai: at('13:01'), batasAwal: at('12:00'), segmen: dua }).hasil).toBe('over');
  });
});

describe('Pause: peringatan belum di-resume pukul 16:00 hari yang sama', () => {
  const mulai = at('10:20');
  it('sebelum 16:00 belum peringatan', () => expect(pauseBelumDilanjutkan(mulai, at('15:59'))).toBe(false));
  it('tepat 16:00 peringatan', () => expect(pauseBelumDilanjutkan(mulai, at('16:00'))).toBe(true));
  it('hari berikutnya tetap peringatan', () => {
    expect(pauseBelumDilanjutkan(mulai, toWib('2026-11-25', '08:00'))).toBe(true);
  });
  it('disetujui setelah 16:00 tidak langsung peringatan', () => {
    expect(pauseBelumDilanjutkan(at('16:30'), at('16:31'))).toBe(false);
    expect(pauseBelumDilanjutkan(at('16:00'), at('16:00'))).toBe(false);
  });
  it('disetujui 15:59 lalu 16:00 peringatan', () => {
    expect(pauseBelumDilanjutkan(at('15:59'), at('16:00'))).toBe(true);
  });
});

describe('Pause: aturan pengajuan dan resume', () => {
  it('PIC boleh mengajukan saat produksi atau revisi, tidak saat lainnya', () => {
    expect(bolehAjukanPause({ status: 'on_progress', tahapAktif: 'produksi', sedangPause: false, adaPermintaanTerbuka: false })).toBeNull();
    expect(bolehAjukanPause({ status: 'rejected_head_dm', tahapAktif: 'revisi', sedangPause: false, adaPermintaanTerbuka: false })).toBeNull();
    expect(bolehAjukanPause({ status: 'to_do', tahapAktif: 'produksi', sedangPause: false, adaPermintaanTerbuka: false })).not.toBeNull();
    expect(bolehAjukanPause({ status: 'pending_head_multimedia', tahapAktif: 'head_multimedia', sedangPause: false, adaPermintaanTerbuka: false })).not.toBeNull();
  });
  it('tidak boleh ganda atau saat sedang pause', () => {
    expect(bolehAjukanPause({ status: 'on_progress', tahapAktif: 'produksi', sedangPause: true, adaPermintaanTerbuka: false })).not.toBeNull();
    expect(bolehAjukanPause({ status: 'on_progress', tahapAktif: 'produksi', sedangPause: false, adaPermintaanTerbuka: true })).not.toBeNull();
  });
  it('resume hanya saat sedang pause, tidak diblokir konten lain', () => {
    expect(bolehResume({ sedangPause: true })).toBeNull();
    expect(bolehResume({ sedangPause: false })).not.toBeNull();
  });
  it('peringatan bentrok saat resume bila jendela beririsan dengan konten lain', () => {
    const w = peringatanResumeBentrok(at('14:00'), at('15:40'), [
      { judul: 'Reel B', mulai: at('13:00'), selesai: at('14:30') },
      { judul: 'Reel C', mulai: at('15:40'), selesai: at('16:00') },
    ]);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('Reel B');
  });
});

describe('Pause: alur dua tahap permintaan', () => {
  it('setuju Head Multimedia lanjut ke Manager, setuju Manager menjadi disetujui', () => {
    expect(statusPermintaanPause('pending_head_multimedia', 'approve')).toBe('pending_manager_smbd');
    expect(statusPermintaanPause('pending_manager_smbd', 'approve')).toBe('disetujui');
  });
  it('tolak di tahap mana pun menjadi ditolak', () => {
    expect(statusPermintaanPause('pending_head_multimedia', 'reject')).toBe('ditolak');
    expect(statusPermintaanPause('pending_manager_smbd', 'reject')).toBe('ditolak');
  });
});

describe('Pause: notifikasi', () => {
  const base = {
    id: 1, konten_id: 9, judul: 'Reel A', alasan: 'urgent', picUserId: 5, picNama: 'Anggri',
    diajukanAt: at('10:00'), disetujuiAt: null, keputusan: [],
  };
  it('approver tahap yang tepat mendapat satu notifikasi permintaan masuk', () => {
    const pauses = [{ ...base, status: 'pending_head_multimedia' as const }];
    expect(notifikasiPause({ userId: 1, role: 'head_multimedia', pauses, now: at('10:05') })).toHaveLength(1);
    expect(notifikasiPause({ userId: 2, role: 'manager_smbd', pauses, now: at('10:05') })).toHaveLength(0);
  });
  it('PIC mendapat hasil penolakan', () => {
    const pauses = [{ ...base, status: 'ditolak' as const, keputusan: [{ role: 'head_multimedia', keputusan: 'reject' as const, alasan: 'sibuk', approverNama: 'Ibu', diputuskanAt: at('10:10') }] }];
    const n = notifikasiPause({ userId: 5, role: 'tim_multimedia', pauses, now: at('10:30') });
    expect(n).toHaveLength(1);
    expect(n[0].detail).toContain('sibuk');
  });
  it('PIC mendapat peringatan 16:00 bila belum resume', () => {
    const pauses = [{ ...base, status: 'disetujui' as const, disetujuiAt: at('10:20') }];
    expect(notifikasiPause({ userId: 5, role: 'tim_multimedia', pauses, now: at('15:00') })[0].level).toBe('info');
    expect(notifikasiPause({ userId: 5, role: 'tim_multimedia', pauses, now: at('16:00') })[0].level).toBe('warning');
  });
});

describe('Pause: ringkasan jumlah dan menit per konten/PIC', () => {
  it('menjumlahkan segmen selesai', () => {
    const r = ringkasPause([
      { kontenId: 1, picUserId: 5, mulai: at('10:20'), selesai: at('14:00') },
      { kontenId: 1, picUserId: 5, mulai: at('14:30'), selesai: at('15:00') },
      { kontenId: 2, picUserId: 5, mulai: at('09:00'), selesai: at('09:10') },
    ]);
    expect(r.perKonten[1]).toEqual({ jumlah: 2, menit: 250 });
    expect(r.perPic[5]).toEqual({ jumlah: 3, menit: 260 });
  });
  it('segmen yang masih berjalan dihitung dengan waktu sekarang', () => {
    const r = ringkasPause([{ kontenId: 1, picUserId: 5, mulai: at('10:00'), selesai: null }], at('10:30'));
    expect(r.perKonten[1]).toEqual({ jumlah: 1, menit: 30 });
  });
});

describe('Monitoring: pausePerPic', () => {
  it('PIC tanpa Pause -> 0 dan 0', () => {
    expect(pausePerPic([], 5)).toEqual({ jumlah: 0, menit: 0 });
  });
  it('Pause ditolak/dibatalkan tidak punya segmen, jadi tidak dihitung; segmen PIC lain diabaikan', () => {
    const segmen = [
      { kontenId: 1, picUserId: 5, mulai: at('10:20'), selesai: at('13:40') },
      { kontenId: 2, picUserId: 6, mulai: at('09:00'), selesai: at('10:00') },
    ];
    expect(pausePerPic(segmen, 5)).toEqual({ jumlah: 1, menit: 200 });
  });
  it('beberapa segmen dijumlahkan, dan bisa dibatasi ke konten periode', () => {
    const segmen = [
      { kontenId: 1, picUserId: 5, mulai: at('10:00'), selesai: at('11:00') },
      { kontenId: 1, picUserId: 5, mulai: at('14:00'), selesai: at('14:30') },
      { kontenId: 9, picUserId: 5, mulai: at('09:00'), selesai: at('09:10') },
    ];
    expect(pausePerPic(segmen, 5)).toEqual({ jumlah: 3, menit: 100 });
    expect(pausePerPic(segmen, 5, new Set([1]))).toEqual({ jumlah: 2, menit: 90 });
  });
  it('segmen berjalan dihitung sampai sekarang', () => {
    expect(pausePerPic([{ kontenId: 1, picUserId: 5, mulai: at('10:00'), selesai: null }], 5, undefined, at('10:30'))).toEqual({ jumlah: 1, menit: 30 });
  });
});
