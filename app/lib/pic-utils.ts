import { STAFF_NAMES, USERS, PENDING_HASIL, REJECTED_HASIL, REJECTED_IDE } from './workflow';

export { USER_NAMES, APPROVAL_ROLES, canEditKonten, canDeleteKonten, canCancelKonten } from './workflow';

export const PIC_JABATAN: Record<string, string> = Object.fromEntries(STAFF_NAMES.map(n => [n, 'Tim Multimedia']));

const USER_JABATAN: Record<string, string> = Object.fromEntries(USERS.map(u => [u.name, u.label]));

export const STAGE_BY_ROLE: Record<string, { label: string }> = {
  head_dm: { label: 'Head Digital Marketing' },
  manager_smbd: { label: 'MANAGER PROMO & MARKETING' },
};

export function isRejectedStatus(status: string): boolean {
  return REJECTED_HASIL.includes(status) || REJECTED_IDE.includes(status);
}

export function isPendingApprovalStatus(status: string): boolean {
  return PENDING_HASIL.includes(status);
}

export function canSubmitLink(status: string): boolean {
  return status === 'on_progress' || REJECTED_HASIL.includes(status) || PENDING_HASIL.includes(status);
}

export function formatPicLabel(nama: string | null | undefined): string {
  if (!nama) return '-';
  const jabatan = PIC_JABATAN[nama];
  return jabatan ? `${nama} - ${jabatan}` : nama;
}

export function formatUserLabel(nama: string | null | undefined): string {
  if (!nama) return '-';
  const jabatan = USER_JABATAN[nama];
  return jabatan ? `${nama} - ${jabatan}` : nama;
}

const KODE_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function formatKontenKode(k: { id: number; jenis_konten_nama?: string | null; tanggal_tayang?: string | null }): string {
  const words = (k.jenis_konten_nama ?? '').trim().split(/\s+/).filter(Boolean);
  const initials = words.length >= 2
    ? words.map(w => w[0]).join('').toUpperCase().slice(0, 4)
    : words.length === 1 ? words[0].slice(0, 3).toUpperCase()
    : 'KNT';
  const dt = k.tanggal_tayang ?? '';
  const mmyyyy = dt.length >= 10 ? dt.slice(5, 7) + dt.slice(0, 4) : '000000';
  const s = k.id;
  const rand = KODE_CHARS[s % 36] + KODE_CHARS[Math.floor(s / 36) % 36] + KODE_CHARS[Math.floor(s / 1296) % 36];
  return `${initials}-${mmyyyy}-${rand}`;
}
