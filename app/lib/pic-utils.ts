export const PIC_JABATAN: Record<string, string> = {
  Anggri: 'Tim Multimedia',
  Putri: 'Tim Sosmed',
  Sikin: 'Tim Sosmed',
};

const USER_JABATAN: Record<string, string> = {
  ...PIC_JABATAN,
  Eka: 'Head Multimedia',
  'Eka Saputra': 'Head Multimedia',
  Rian: 'Head Digital Marketing',
  'Rian Pratama': 'Head Digital Marketing',
  Dede: 'Manager SMBD',
  'Dede Kurniawan': 'Manager SMBD',
};

export const USER_NAMES: Record<string, string> = {
  '1': 'Anggri', '2': 'Putri', '3': 'Sikin', '4': 'Dede', '5': 'Eka', '6': 'Rian',
};

export const APPROVAL_ROLES = ['head_multimedia', 'head_dm', 'manager_smbd'];

export const STAGE_BY_ROLE: Record<string, { tahap: number; pending: string; rejected: string; label: string }> = {
  head_multimedia: { tahap: 1, pending: 'pending_head_multimedia', rejected: 'rejected_head_multimedia', label: 'Head Multimedia' },
  head_dm: { tahap: 2, pending: 'pending_head_dm', rejected: 'rejected_head_dm', label: 'Head Digital Marketing' },
  manager_smbd: { tahap: 3, pending: 'pending_manager_smbd', rejected: 'rejected_manager_smbd', label: 'Manager SMBD' },
};

export function isRejectedStatus(status: string): boolean {
  return status.startsWith('rejected_');
}

export function canSubmitLink(status: string): boolean {
  return status === 'on_progress' || isRejectedStatus(status);
}

const EDIT_LOCK_DAYS = 30;

export function canEditKonten(status: string, doneAt: string | null | undefined): boolean {
  if (status === 'to_do' || status === 'on_progress') return true;
  if (status !== 'done') return false;
  if (!doneAt) return true;
  const elapsedDays = (Date.now() - new Date(doneAt).getTime()) / (1000 * 60 * 60 * 24);
  return elapsedDays >= EDIT_LOCK_DAYS;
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
