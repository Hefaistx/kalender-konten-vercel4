// Master Waktu Notifikasi: tiga pengingat tetap. Modul murni (tanpa akses database) agar mudah diuji.

export type JenisNotifikasi = 'produksi' | 'approval' | 'unggah';

export const JENIS_NOTIFIKASI: JenisNotifikasi[] = ['produksi', 'approval', 'unggah'];

export const JENIS_NOTIFIKASI_LABEL: Record<JenisNotifikasi, string> = {
  produksi: 'Deadline Produksi',
  approval: 'Batas Approval',
  unggah: 'Batas Unggah Sosmed',
};

export type ReminderConfig = { menit: number; aktif: boolean };
export type NotifConfig = Record<JenisNotifikasi, ReminderConfig>;

/** Nilai bawaan PRD, dipakai bila master belum dimigrasi. */
export const DEFAULT_NOTIF_CONFIG: NotifConfig = {
  produksi: { menit: 15, aktif: true },
  approval: { menit: 5, aktif: true },
  unggah: { menit: 5, aktif: true },
};

/** Pengingat muncul bila aktif dan sisa waktu ke batas masih positif serta tidak lebih dari menit pengingat. */
export function reminderDue(config: NotifConfig, jenis: JenisNotifikasi, sisaMenit: number): boolean {
  const c = config[jenis];
  return c.aktif && sisaMenit > 0 && sisaMenit <= c.menit;
}
