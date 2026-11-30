// Aturan Pause: modul murni (tanpa DB), diuji di pause.test.ts.
// Pause = jeda produksi PIC yang disetujui Head Multimedia lalu Manager BDSM; waktu jeda tidak dihitung
// terhadap batas produksi PIC. Batas approval/upload dan Jam Tayang tidak pernah bergeser.

import {
  JendelaLain,
  StatusSla,
  TahapKode,
  WORK_END,
  addMinutes,
  diffMinutes,
  fmtDurasi,
  jendelaBentrok,
  statusSla,
  toWib,
  wibDateStr,
  wibHHmm,
} from './sla';

export type StatusPermintaanPause =
  | 'pending_head_multimedia'
  | 'pending_manager_smbd'
  | 'disetujui' // Manager setuju, konten sedang dijeda
  | 'ditolak'
  | 'dilanjutkan' // sudah di-resume
  | 'dibatalkan'; // konten keburu disubmit sebelum diputuskan

export const PAUSE_PENDING: StatusPermintaanPause[] = ['pending_head_multimedia', 'pending_manager_smbd'];

export const PAUSE_TAHAP_ROLE: Record<'pending_head_multimedia' | 'pending_manager_smbd', string> = {
  pending_head_multimedia: 'head_multimedia',
  pending_manager_smbd: 'manager_smbd',
};

/**
 * Sisa waktu produksi (menit) yang dibekukan saat Manager menyetujui. Minus berarti sudah Over sebelum dijeda:
 * keterlambatan itu tetap dihitung, yang dimaafkan hanya lama jedanya.
 */
export function sisaProduksiSaatDisetujui(batasProduksi: Date, disetujuiAt: Date): number {
  const sisa = diffMinutes(batasProduksi, disetujuiAt);
  // sisa dan keterlambatan sama-sama dibulatkan ke atas, seperti hitungan Over di statusSla
  return sisa >= 0 ? Math.ceil(sisa) : Math.floor(sisa);
}

export const fmtSisaProduksi = (sisaMenit: number): string =>
  sisaMenit < 0 ? `Over ${fmtDurasi(sisaMenit)}` : fmtDurasi(sisaMenit);

/**
 * Waktu pembanding terhadap batas sebuah tahap yang belum selesai. Selama dijeda, produksi dan revisi berhenti
 * di waktu Pause disetujui, sehingga Over yang sudah ada tetap terlihat tanpa bertambah.
 */
export function waktuAcuanSla(tahap: string, now: Date, dijedaSejak: Date | string | null | undefined): Date {
  return dijedaSejak && (tahap === 'produksi' || tahap === 'revisi') ? new Date(dijedaSejak) : now;
}

/** Deadline produksi baru saat Resume = waktu resume + sisa waktu. */
export function deadlineSetelahResume(resumeAt: Date, sisaMenit: number): Date {
  return addMinutes(resumeAt, sisaMenit);
}

export type SegmenPause = { mulai: Date; selesai: Date };

/** Total menit jeda dari segmen yang sudah selesai. */
export function totalMenitJeda(segmen: SegmenPause[]): number {
  return segmen.reduce((s, x) => s + Math.max(0, Math.round(diffMinutes(x.selesai, x.mulai))), 0);
}

/**
 * Status SLA produksi PIC: waktu jeda dimaafkan, jadi produksi diukur terhadap batas awal yang digeser
 * sebesar total jeda. Hanya soal produksi; Status SLA konten sendiri tetap hanya bergantung pada Jam Tayang.
 */
export function produksiStatusSlaDenganPause(a: {
  selesai: Date;
  batasAwal: Date;
  segmen: SegmenPause[];
}): { hasil: StatusSla; overMenit: number } {
  return statusSla(a.selesai, addMinutes(a.batasAwal, totalMenitJeda(a.segmen)));
}

/**
 * True bila Pause yang disetujui sebelum 16:00 (jam kerja berakhir) belum di-resume pada 16:00 hari itu atau sesudahnya.
 * Pause yang disetujui pukul 16:00 atau lebih tidak langsung memicu peringatan.
 */
export function pauseBelumDilanjutkan(mulaiPause: Date, now: Date): boolean {
  const akhir = toWib(wibDateStr(mulaiPause), WORK_END);
  return mulaiPause < akhir && now >= akhir;
}

/** Pesan penolakan bila PIC belum boleh mengajukan Pause; null bila boleh. */
export function bolehAjukanPause(a: {
  status: string;
  tahapAktif: TahapKode | null;
  sedangPause: boolean;
  adaPermintaanTerbuka: boolean;
}): string | null {
  if (a.sedangPause) return 'Konten sedang dijeda.';
  if (a.adaPermintaanTerbuka) return 'Sudah ada permintaan Pause yang menunggu persetujuan.';
  const produksi = a.status === 'on_progress' && a.tahapAktif === 'produksi';
  const revisi = a.status.startsWith('rejected_') && a.tahapAktif === 'revisi';
  if (!produksi && !revisi) return 'Pause hanya bisa diajukan saat konten sedang diproduksi atau direvisi.';
  return null;
}

/** Resume tidak pernah diblokir selain karena konten memang tidak sedang dijeda. */
export function bolehResume(a: { sedangPause: boolean }): string | null {
  return a.sedangPause ? null : 'Konten tidak sedang dijeda.';
}

/** Peringatan saja: jendela produksi baru (resume sampai deadline baru) beririsan dengan konten lain milik PIC. */
export function peringatanResumeBentrok(resumeAt: Date, deadlineBaru: Date, lain: JendelaLain[]): string[] {
  if (deadlineBaru < resumeAt) deadlineBaru = resumeAt; // sudah Over: batas baru ada di belakang waktu Resume
  return lain
    .filter(o => jendelaBentrok(resumeAt, deadlineBaru, o.mulai, o.selesai))
    .map(
      o =>
        `Setelah Resume, produksi (${wibHHmm(resumeAt)}-${wibHHmm(deadlineBaru)}) beririsan dengan "${o.judul}" ` +
        `(${wibHHmm(o.mulai)}-${wibHHmm(o.selesai)}). Resume tetap dilanjutkan.`
    );
}

/** Status permintaan Pause sesudah keputusan satu tahap approval. */
export function statusPermintaanPause(
  saatIni: 'pending_head_multimedia' | 'pending_manager_smbd',
  keputusan: 'approve' | 'reject'
): StatusPermintaanPause {
  if (keputusan === 'reject') return 'ditolak';
  return saatIni === 'pending_head_multimedia' ? 'pending_manager_smbd' : 'disetujui';
}

export type SegmenCatat = { kontenId: number; picUserId: number; mulai: Date; selesai: Date | null };
export type JumlahMenit = { jumlah: number; menit: number };

/** Helper Monitoring: jumlah Pause dan menit jeda per konten dan per PIC. Segmen terbuka dihitung sampai `now`. */
export function ringkasPause(segmen: SegmenCatat[], now?: Date) {
  const perKonten: Record<number, JumlahMenit> = {};
  const perPic: Record<number, JumlahMenit> = {};
  for (const s of segmen) {
    const akhir = s.selesai ?? now ?? s.mulai;
    const menit = Math.max(0, Math.round(diffMinutes(akhir, s.mulai)));
    for (const [map, key] of [[perKonten, s.kontenId], [perPic, s.picUserId]] as const) {
      const cur = map[key] ?? { jumlah: 0, menit: 0 };
      cur.jumlah += 1;
      cur.menit += menit;
      map[key] = cur;
    }
  }
  return { perKonten, perPic };
}

/**
 * Jumlah Pause dan total menit jeda satu PIC (user id). Segmen hanya ada untuk Pause yang disetujui, jadi
 * permintaan ditolak atau dibatalkan tidak ikut. `kontenIds` membatasi ke konten tertentu (mis. periode Monitoring).
 * Segmen yang masih berjalan dihitung sampai `now`.
 */
export function pausePerPic(segmen: SegmenCatat[], picUserId: number, kontenIds?: Set<number>, now?: Date): JumlahMenit {
  const mine = segmen.filter(s => s.picUserId === picUserId && (!kontenIds || kontenIds.has(s.kontenId)));
  return ringkasPause(mine, now).perPic[picUserId] ?? { jumlah: 0, menit: 0 };
}

// ---------- notifikasi ----------

export type PauseNotif = { id: string; level: 'info' | 'warning' | 'danger'; title: string; detail: string; konten_id: number };

export type PauseNotifInput = {
  id: number;
  konten_id: number;
  judul: string;
  status: StatusPermintaanPause;
  alasan: string;
  picUserId: number;
  picNama: string | null;
  diajukanAt: Date;
  disetujuiAt: Date | null;
  keputusan: { role: string; keputusan: 'approve' | 'reject'; alasan: string | null; approverNama: string | null; diputuskanAt: Date }[];
};

/**
 * Notifikasi Pause: approver mendapat satu notifikasi saat permintaan masuk untuk tahapnya, PIC mendapat hasilnya,
 * dan PIC mendapat peringatan bila jeda belum dilanjutkan pukul 16:00 (tanpa tindakan otomatis).
 */
export function notifikasiPause(a: { userId: number; role: string; pauses: PauseNotifInput[]; now: Date }): PauseNotif[] {
  const out: PauseNotif[] = [];
  for (const p of a.pauses) {
    if ((p.status === 'pending_head_multimedia' && a.role === 'head_multimedia') || (p.status === 'pending_manager_smbd' && a.role === 'manager_smbd')) {
      out.push({
        id: `${p.konten_id}-pause-${p.id}-masuk`, level: 'info', konten_id: p.konten_id,
        title: `Permintaan Pause masuk: ${p.judul}`,
        detail: `${p.picNama ?? 'PIC'} meminta Pause. Alasan: ${p.alasan}`,
      });
    }
    if (p.picUserId !== a.userId) continue;
    const tolak = p.keputusan.find(k => k.keputusan === 'reject');
    if (p.status === 'ditolak' && tolak && wibDateStr(tolak.diputuskanAt) === wibDateStr(a.now)) {
      out.push({
        id: `${p.konten_id}-pause-${p.id}-ditolak`, level: 'warning', konten_id: p.konten_id,
        title: `Pause ditolak: ${p.judul}`,
        detail: `Ditolak ${tolak.approverNama ?? ''}${tolak.alasan ? `: ${tolak.alasan}` : ''}. Konten tetap berjalan.`,
      });
    }
    if (p.status === 'disetujui' && p.disetujuiAt) {
      if (pauseBelumDilanjutkan(p.disetujuiAt, a.now)) {
        out.push({
          id: `${p.konten_id}-pause-${p.id}-belum-resume`, level: 'warning', konten_id: p.konten_id,
          title: `Pause belum dilanjutkan: ${p.judul}`,
          detail: `Konten dijeda sejak ${wibHHmm(p.disetujuiAt)} dan belum di-Resume sampai ${WORK_END}. Tidak ada tindakan otomatis.`,
        });
      } else {
        out.push({
          id: `${p.konten_id}-pause-${p.id}-disetujui`, level: 'info', konten_id: p.konten_id,
          title: `Pause disetujui: ${p.judul}`,
          detail: `Produksi dijeda sejak ${wibHHmm(p.disetujuiAt)}. Lanjutkan (Resume) sebelum ${WORK_END}.`,
        });
      }
    }
  }
  return out;
}
