// Pembentuk baris ekspor Daftar Konten (Excel): baris terfilter menjadi kolom yang sama dengan tabel di layar.
import { STATUS_TAYANG_LABEL, StatusTayang, TAHAP_LABEL, TahapKode, diffMinutes, fmtDurasi, fmtJam, unggahMulai, wibDateStr } from './sla';
import { formatPicLabel } from './pic-utils';

export type KontenExportRow = {
  id: number;
  tanggal_tayang: string;
  tanggal_produksi: string | null;
  plotted_at: string | null;
  kategori?: string;
  bobot: string | null;
  produksi_durasi_menit: number | null;
  produksi_rencana: { rencana_mulai: string | null; rencana_selesai: string | null } | null;
  tahap_aktif: { tahap: string; attempt: number; tersedia_at: string; batas_at: string | null; durasi_menit: number; rencana_mulai: string | null } | null;
  jam_tayang: string | null;
  jam_manager: string | null;
  status_sla?: StatusTayang | null; // penilaian SLA konten (sama dengan Monitoring); kosong = belum dinilai
  workflow_status: string;
  pic_name: string | null;
  platform_nama: string | null;
  jenis_konten_nama: string | null;
  tipe_konten_nama: string | null;
  akun_nama: string | null;
  tipe_lokasi: string | null;
  lokasi_kota: string | null;
  properti_nama: string | null;
  materi: string | null;
  target_insight_nama: string | null;
};

export const STATUS_LABELS: Record<string, string> = {
  belum_ada_jam_tayang: 'Belum Ada Jam Tayang',
  menunggu_plotting: 'Menunggu Plotting',
  to_do: 'To-Do',
  on_progress: 'On Progress',
  pending_head_multimedia: 'Pending Head Multimedia',
  rejected_head_multimedia: 'Rejected - Head Multimedia',
  pending_head_dm: 'Pending Head Digital Marketing',
  rejected_head_dm: 'Rejected - Head Digital Marketing',
  pending_manager_smbd: 'Pending Manager BDSM',
  rejected_manager_smbd: 'Rejected - Manager BDSM',
  waiting_publish: 'Waiting Publish',
  done: 'Done',
  cancelled: 'Cancelled',
  taken_down: 'Taken Down',
};

export function formatKontenId(k: { id: number; jenis_konten_nama?: string | null; tanggal_tayang?: string | null }): string {
  const words = (k.jenis_konten_nama ?? '').trim().split(/\s+/).filter(Boolean);
  const initials = words.length >= 2
    ? words.map(w => w[0]).join('').toUpperCase().slice(0, 4)
    : words.length === 1 ? words[0].slice(0, 3).toUpperCase()
    : 'KNT';
  const dt = k.tanggal_tayang ?? '';
  const mmyyyy = dt.length >= 10 ? dt.slice(5, 7) + dt.slice(0, 4) : '000000';
  const CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const s = k.id;
  const rand = CHARS[s % 36] + CHARS[Math.floor(s / 36) % 36] + CHARS[Math.floor(s / 1296) % 36];
  return `${initials}-${mmyyyy}-${rand}`;
}

export function formatDateDMY(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
}

export function buildLokasi(tipe: string | null, kota: string | null, properti: string | null): string {
  if (!tipe) return '-';
  if (tipe === 'global') return 'Global';
  if (tipe === 'kota') return kota ?? 'Kota';
  if (tipe === 'segmented') return properti ?? (kota ? kota : 'Segmented');
  if (tipe === 'lokasi') return properti ?? 'Lokasi';
  return tipe;
}

export function buildPlatformStr(platform: string | null, tipe: string | null): string {
  if (!platform) return '-';
  const label = !tipe ? null
    : tipe === 'global' ? 'Global'
    : tipe === 'kota' ? 'Kota'
    : tipe === 'lokasi' ? 'Lokasi'
    : tipe === 'segmented' ? 'Segmented'
    : null;
  if (!label) return platform;
  return platform.split(', ').map(p => `${p} - ${label}`).join(', ');
}

const tglDMY = (iso: string) => wibDateStr(new Date(iso)).split('-').reverse().join('-');

/** Jam Mulai Approval Manager hasil plotting; null bila konten belum diplot. */
export function jamMulaiApprovalManager(k: Pick<KontenExportRow, 'plotted_at' | 'jam_manager'>): { tanggal: string; jam: string } | null {
  return k.plotted_at && k.jam_manager ? { tanggal: tglDMY(k.jam_manager), jam: fmtJam(k.jam_manager) } : null;
}

/** Teks kolom Sisa Waktu, sama dengan yang tampil di tabel. nowMs null = jam simulasi belum siap. */
export function sisaWaktuText(k: KontenExportRow, nowMs: number | null): string {
  const t = k.tahap_aktif && k.tahap_aktif.batas_at && !['done', 'cancelled', 'taken_down'].includes(k.workflow_status) ? k.tahap_aktif : null;
  if (!t) return '-';
  const label = TAHAP_LABEL[t.tahap as TahapKode] ?? t.tahap;
  if (t.tahap === 'unggah' && nowMs !== null) {
    const buka = unggahMulai(new Date(t.tersedia_at), t.rencana_mulai ? new Date(t.rencana_mulai) : null);
    if (nowMs < buka.getTime()) return `- (Jadwal upload dibuka ${fmtJam(buka.toISOString())} ${tglDMY(buka.toISOString())})`;
  }
  const info = `${label} · batas ${fmtJam(t.batas_at)} ${tglDMY(t.batas_at!)}`;
  if (nowMs === null) return `- (${info})`;
  const sisa = diffMinutes(new Date(t.batas_at!), new Date(nowMs));
  return `${sisa >= 0 ? fmtDurasi(sisa) : `Over ${fmtDurasi(-sisa)}`} (${info})`;
}

export const KONTEN_EXPORT_HEAD = [
  'No.', 'ID', 'Materi', 'Tgl Tayang', 'Akun', 'Platform', 'Konten', 'Jenis Konten',
  'PIC', 'Bobot', 'Tgl Produksi', 'Jam Mulai Approval Manager', 'Sisa Waktu', 'Lokasi', 'Target Insight', 'Status', 'Status SLA',
];

/** Baris terfilter (seluruh halaman, bukan hanya halaman aktif) menjadi baris ekspor; kosong menghasilkan daftar kosong. */
export function buildKontenExportRows(rows: KontenExportRow[], nowMs: number | null): (string | number)[][] {
  return rows.map((k, i) => {
    const tayang = formatDateDMY(k.tanggal_tayang) + (k.jam_tayang ? ` ${fmtJam(k.jam_tayang)} WIB` : '');
    const bobot = k.plotted_at && k.bobot
      ? `${k.bobot === 'major' ? 'Major' : 'Minor'}${k.produksi_durasi_menit ? ` · ${fmtDurasi(k.produksi_durasi_menit)}` : ''}`
      : '-';
    const r = k.produksi_rencana;
    const produksi = (k.plotted_at || k.kategori === 'non_sosmed') && k.tanggal_produksi
      ? formatDateDMY(k.tanggal_produksi) + (k.plotted_at && r?.rencana_mulai && r.rencana_selesai ? ` ${fmtJam(r.rencana_mulai)}–${fmtJam(r.rencana_selesai)} WIB` : '')
      : '-';
    const manager = jamMulaiApprovalManager(k);
    return [
      i + 1,
      formatKontenId(k),
      k.materi ?? '-',
      tayang,
      k.akun_nama ?? '-',
      buildPlatformStr(k.platform_nama, k.tipe_lokasi),
      k.tipe_konten_nama ?? '-',
      k.jenis_konten_nama ?? '-',
      formatPicLabel(k.pic_name),
      bobot,
      produksi,
      manager ? `${manager.tanggal} ${manager.jam} WIB` : '-',
      sisaWaktuText(k, nowMs),
      buildLokasi(k.tipe_lokasi, k.lokasi_kota, k.properti_nama),
      k.target_insight_nama ?? '-',
      STATUS_LABELS[k.workflow_status] ?? k.workflow_status,
      k.status_sla ? STATUS_TAYANG_LABEL[k.status_sla] : '-',
    ];
  });
}
