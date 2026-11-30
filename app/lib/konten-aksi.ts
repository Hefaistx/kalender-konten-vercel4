// Syarat tampil tombol aksi Pause, Resume, dan Reschedule; dipakai Daftar Konten dan detail konten.
// Hanya mengatur tampilan; penolakan sebenarnya tetap di server (lib/pause.ts, lib/reschedule.ts).
import { isNonSosmed } from './sla';
import { PAUSE_TAHAP_ROLE } from './pause';

export type KontenAksi = {
  workflow_status: string;
  kategori?: string | null;
  plotted_at?: unknown;
  jam_tayang?: unknown;
  sedang_pause?: boolean;
  pause_terbuka?: boolean;      // ada permintaan Pause yang menunggu persetujuan
  reschedule_terbuka?: boolean; // ada permintaan Reschedule yang menunggu persetujuan
};

export function tampilAjukanPause(k: KontenAksi, pic: boolean): boolean {
  return pic && !k.sedang_pause && !k.pause_terbuka && !!k.plotted_at
    && (k.workflow_status === 'on_progress' || k.workflow_status.startsWith('rejected_'));
}

export function tampilResume(k: KontenAksi, pic: boolean): boolean {
  return pic && !!k.sedang_pause;
}

export function tampilAjukanReschedule(k: KontenAksi, role: string): boolean {
  return (role === 'head_multimedia' || role === 'head_dm') && !isNonSosmed(k.kategori)
    && !k.reschedule_terbuka && !!k.jam_tayang && ['menunggu_plotting', 'to_do'].includes(k.workflow_status);
}

/** Tombol Setujui/Tolak Pause: hanya approver tahap yang sedang menunggu. */
export function tampilKeputusanPause(status: string | undefined, role: string): boolean {
  return !!status && PAUSE_TAHAP_ROLE[status as keyof typeof PAUSE_TAHAP_ROLE] === role;
}

export function tampilKeputusanReschedule(adaMenunggu: boolean, role: string): boolean {
  return adaMenunggu && role === 'manager_smbd';
}
