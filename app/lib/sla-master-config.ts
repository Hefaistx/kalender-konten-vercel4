import { JENIS_NOTIFIKASI_LABEL } from '@/lib/notif-config';

// Konfigurasi tampilan tiga master durasi (dipakai halaman daftar, detail, tambah, dan edit).

export type MasterKind = 'waktu-tahapan' | 'bobot-task' | 'durasi-revisi' | 'waktu-notifikasi';

export const MASTER_TABS: { kind: MasterKind; label: string }[] = [
  { kind: 'waktu-tahapan', label: 'Waktu Approval' },
  { kind: 'bobot-task', label: 'Bobot Task' },
  { kind: 'durasi-revisi', label: 'Durasi Revisi' },
  { kind: 'waktu-notifikasi', label: 'Waktu Notifikasi' },
];

export const MASTER_INFO: Record<MasterKind, { title: string; singular: string; desc: string }> = {
  'waktu-tahapan': {
    title: 'Master Waktu Approval',
    singular: 'Waktu Approval',
    desc: 'Durasi maksimal tiap Tahap Approval. Kategori Approval: Head Multimedia, Head Digital Marketing, Manager BDSM. Kategori Publikasi: Unggah Link. Kategori bersifat tetap.',
  },
  'bobot-task': {
    title: 'Master Bobot Task',
    singular: 'Bobot Task',
    desc: 'Durasi produksi menurut bobot (Major atau Minor) dan jenis konten.',
  },
  'durasi-revisi': {
    title: 'Master Durasi Revisi',
    singular: 'Durasi Revisi',
    desc: 'Durasi revisi menurut tingkat revisi (Minor atau Major) dan jenis konten. Dipilih approver saat reject.',
  },
  'waktu-notifikasi': {
    title: 'Master Waktu Notifikasi',
    singular: 'Waktu Notifikasi',
    desc: 'Tiga pengingat tetap: Deadline Produksi, Batas Approval, dan Batas Unggah Sosmed. Atur berapa menit sebelum batas pengingat muncul dan aktifkan atau nonaktifkan. Pengingat tidak bisa ditambah atau dihapus.',
  },
};

export const TAHAPAN_LABEL: Record<string, string> = {
  head_multimedia: 'Head Multimedia',
  head_dm: 'Head Digital Marketing',
  manager_smbd: 'Manager BDSM',
  unggah: 'Unggah Link',
};

/** Kategori tiap tahapan: tetap (tidak bisa ditambah), mengikuti tahapannya. */
export const KATEGORI_TAHAPAN: Record<string, { label: string; keterangan: string }> = {
  head_multimedia: { label: 'Approval', keterangan: 'Ikut rantai pengerjaan, dihitung mundur dari jam approval Manager.' },
  head_dm: { label: 'Approval', keterangan: 'Ikut rantai pengerjaan, dihitung mundur dari jam approval Manager.' },
  manager_smbd: { label: 'Approval', keterangan: 'Ikut rantai pengerjaan, dihitung mundur dari jam approval Manager.' },
  unggah: { label: 'Publikasi', keterangan: 'Jadwal upload Staff Sosmed, dihitung mundur dari jam tayang.' },
};

export const BOBOT_LABEL: Record<string, string> = { major: 'Major', minor: 'Minor' };

export type MasterRow = {
  id: number;
  tahapan?: string;
  bobot?: string;
  tingkat?: string;
  jenis_konten_id?: number;
  jenis_konten_nama?: string;
  durasi_menit: number;
  jenis?: string;
  menit_sebelum?: number;
  aktif?: boolean;
  created_by?: string | null;
  created_at?: string | null;
  updated_by?: string | null;
  updated_at?: string | null;
};

/** Master dengan baris tetap: hanya bisa diedit. */
export const isEditOnly = (kind: MasterKind) => kind === 'waktu-notifikasi';

export function isMasterKind(v: string): v is MasterKind {
  return MASTER_TABS.some(t => t.kind === v);
}

/** Judul baris untuk konfirmasi hapus dan halaman detail. */
export function rowTitle(kind: MasterKind, r: MasterRow): string {
  if (kind === 'waktu-tahapan') return TAHAPAN_LABEL[r.tahapan ?? ''] ?? r.tahapan ?? '-';
  if (kind === 'waktu-notifikasi') return JENIS_NOTIFIKASI_LABEL[r.jenis as keyof typeof JENIS_NOTIFIKASI_LABEL] ?? r.jenis ?? '-';
  if (kind === 'bobot-task') return `${r.jenis_konten_nama ?? '-'} · ${BOBOT_LABEL[r.bobot ?? ''] ?? r.bobot}`;
  return `${r.jenis_konten_nama ?? '-'} · ${r.tingkat}`;
}
