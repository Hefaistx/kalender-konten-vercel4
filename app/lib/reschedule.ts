// Aturan Reschedule: modul murni (tanpa DB), diuji di reschedule.test.ts.
// Reschedule = pertukaran Jam Tayang antara dua konten Sosmed yang belum Mulai, diajukan Head Multimedia atau
// Head Digital Marketing dan diputuskan Manager BDSM (satu tahap).

import {
  JamTayangLain,
  cekJamTayangBesok,
  cekJarakJamTayang,
  fmtWib,
  wibDateStr,
} from './sla';

export type StatusReschedule = 'menunggu' | 'disetujui' | 'ditolak';

export const ROLE_PENGAJU_RESCHEDULE = ['head_multimedia', 'head_dm'];

/** Status konten yang berarti belum Mulai tetapi sudah punya Jam Tayang. */
const BELUM_MULAI = ['menunggu_plotting', 'to_do'];

export type KontenReschedule = {
  id: number;
  judul: string;
  kategori: string;
  status: string;
  jamTayang: Date | null;
  mulaiAt: Date | null;
};

/** Pesan penolakan bila konten tidak boleh ikut Reschedule; null bila boleh. */
export function kontenBolehReschedule(k: KontenReschedule): string | null {
  if (k.kategori === 'non_sosmed') return 'Konten Non-Sosmed tidak memakai Jam Tayang, jadi tidak bisa di-Reschedule.';
  if (k.status === 'cancelled') return 'Konten sudah dibatalkan.';
  if (!k.jamTayang) return 'Konten belum punya Jam Tayang.';
  if (k.mulaiAt || !BELUM_MULAI.includes(k.status)) return 'Konten sudah Mulai (atau lebih jauh), jadi tidak bisa di-Reschedule.';
  return null;
}

/** Pesan penolakan bila Reschedule belum boleh diajukan; null bila boleh. */
export function bolehMengajukanReschedule(a: {
  role: string;
  a: KontenReschedule;
  b: KontenReschedule;
  adaPendingA: boolean;
  adaPendingB: boolean;
}): string | null {
  if (!ROLE_PENGAJU_RESCHEDULE.includes(a.role)) return 'Reschedule hanya bisa diajukan Head Multimedia atau Head Digital Marketing.';
  if (a.a.id === a.b.id) return 'Pilih dua konten berbeda untuk Reschedule.';
  for (const [k, pending] of [[a.a, a.adaPendingA], [a.b, a.adaPendingB]] as const) {
    const salah = kontenBolehReschedule(k);
    if (salah) return `Konten "${k.judul}": ${salah}`;
    if (pending) return `Konten "${k.judul}" sudah ada dalam permintaan Reschedule yang menunggu keputusan.`;
  }
  return null;
}

/** Selama Reschedule pending, Mulai dan perubahan Jam Tayang/plotting ditolak. null bila tidak terkunci. */
export function alasanTerkunciReschedule(adaPending: boolean, aksi: string): string | null {
  return adaPending
    ? `${aksi} tidak bisa dilakukan: konten sedang menunggu keputusan Reschedule dari Manager BDSM.`
    : null;
}

/** Tukar Jam Tayang kedua konten; Tanggal Tayang (WIB) mengikuti. */
export function tukarJamTayang(a: { jamTayang: Date | null }, b: { jamTayang: Date | null }) {
  const ja = b.jamTayang as Date;
  const jb = a.jamTayang as Date;
  return {
    a: { jamTayang: ja, tanggalTayang: wibDateStr(ja) },
    b: { jamTayang: jb, tanggalTayang: wibDateStr(jb) },
  };
}

/**
 * Validasi ulang hasil tukar dengan aturan Jam Tayang (besok atau lebih, jarak minimal satu Waktu Unggah).
 * `lainnya` boleh memuat A dan B sendiri; keduanya diabaikan karena hanya saling bertukar.
 */
export function validasiTukarJamTayang(a: {
  a: KontenReschedule;
  b: KontenReschedule;
  now: Date;
  waktuUnggah: number;
  lainnya: JamTayangLain[];
}): string | null {
  const x = tukarJamTayang(a.a, a.b);
  const lainnya = a.lainnya.filter(l => l.id !== a.a.id && l.id !== a.b.id);
  for (const baru of [x.a.jamTayang, x.b.jamTayang]) {
    const salah = cekJamTayangBesok(baru, a.now) ?? cekJarakJamTayang({ jamTayang: baru, waktuUnggah: a.waktuUnggah, lainnya });
    if (salah) return salah;
  }
  return null;
}

export function statusSetelahKeputusan(keputusan: 'approve' | 'reject'): StatusReschedule {
  return keputusan === 'approve' ? 'disetujui' : 'ditolak';
}

/**
 * Hasil re-plan satu konten setelah Jam Tayang bertukar: plot yang masih valid dipertahankan; plot yang tidak valid
 * (computePlan error atau bentrok PIC yang memblokir) kembali ke plotting seperti perubahan Jam Tayang biasa.
 */
export function keputusanReplan(a: { status: string; planErrors: string[]; picErrors: string[] }): 'pertahankan' | 'plot_ulang' | 'belum_diplot' {
  if (a.status !== 'to_do') return 'belum_diplot';
  return a.planErrors.length || a.picErrors.length ? 'plot_ulang' : 'pertahankan';
}

// ---------- notifikasi ----------

export type RescheduleNotif = { id: string; level: 'info' | 'warning' | 'danger'; title: string; detail: string; konten_id: number };

export type RescheduleNotifInput = {
  id: number;
  kontenAId: number;
  kontenBId: number;
  judulA: string;
  judulB: string;
  status: StatusReschedule;
  alasan: string;
  requesterUserId: number;
  requesterRole: string;
  requesterNama: string | null;
  diputuskanAt: Date | null;
  approverNama: string | null;
  alasanKeputusan: string | null;
};

/**
 * Head yang tidak mengajukan dan Manager BDSM mendapat notifikasi saat permintaan pending; pengaju mendapat hasilnya
 * pada hari keputusan.
 */
export function notifikasiReschedule(a: { userId: number; role: string; items: RescheduleNotifInput[]; now: Date }): RescheduleNotif[] {
  const out: RescheduleNotif[] = [];
  for (const r of a.items) {
    const pasangan = `"${r.judulA}" dan "${r.judulB}"`;
    if (r.status === 'menunggu') {
      const headLain = ROLE_PENGAJU_RESCHEDULE.includes(a.role) && a.role !== r.requesterRole;
      if (headLain || a.role === 'manager_smbd') {
        out.push({
          id: `${r.kontenAId}-reschedule-${r.id}-masuk`, level: 'info', konten_id: r.kontenAId,
          title: `Permintaan Reschedule: ${r.judulA} dan ${r.judulB}`,
          detail: `${r.requesterNama ?? 'Head'} meminta pertukaran Jam Tayang ${pasangan}${a.role === 'manager_smbd' ? ', menunggu keputusan Manager BDSM' : ''}. Alasan: ${r.alasan}`,
        });
      }
      continue;
    }
    if (r.requesterUserId !== a.userId || !r.diputuskanAt || wibDateStr(r.diputuskanAt) !== wibDateStr(a.now)) continue;
    if (r.status === 'disetujui') {
      out.push({
        id: `${r.kontenAId}-reschedule-${r.id}-disetujui`, level: 'info', konten_id: r.kontenAId,
        title: `Reschedule disetujui: ${r.judulA} dan ${r.judulB}`,
        detail: `Jam Tayang ${pasangan} sudah bertukar (disetujui ${r.approverNama ?? 'Manager BDSM'} ${fmtWib(r.diputuskanAt)}).`,
      });
    } else {
      out.push({
        id: `${r.kontenAId}-reschedule-${r.id}-ditolak`, level: 'warning', konten_id: r.kontenAId,
        title: `Reschedule ditolak: ${r.judulA} dan ${r.judulB}`,
        detail: `Ditolak ${r.approverNama ?? 'Manager BDSM'}${r.alasanKeputusan ? `: ${r.alasanKeputusan}` : ''}. Jam Tayang tidak berubah.`,
      });
    }
  }
  return out;
}
