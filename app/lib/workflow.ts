// Satu sumber aturan alur: user, status, approval bertahap, dan hak akses.

export const USERS = [
  { id: 1, name: 'Anggri',         role: 'tim_multimedia', label: 'Staff Multimedia',       initials: 'AG', color: 'bg-blue-500' },
  { id: 2, name: 'Bagas',          role: 'tim_multimedia', label: 'Staff Multimedia',       initials: 'BG', color: 'bg-indigo-500' },
  { id: 3, name: 'Rani',           role: 'tim_multimedia', label: 'Staff Multimedia',       initials: 'RN', color: 'bg-pink-500' },
  { id: 4, name: 'Putri',          role: 'tim_sosmed',     label: 'Tim Sosmed',             initials: 'PT', color: 'bg-emerald-500' },
  { id: 5, name: 'Sikin',          role: 'tim_sosmed',     label: 'Tim Sosmed',             initials: 'SK', color: 'bg-violet-500' },
  { id: 6, name: 'Saskia Ekky',    role: 'head_dm',        label: 'Head Digital Marketing', initials: 'SE', color: 'bg-cyan-600' },
  { id: 7, name: 'Fadli Hartanto', role: 'manager_smbd',   label: 'MANAGER PROMO & MARKETING', initials: 'FH', color: 'bg-amber-500' },
];

export const USER_ROLES: Record<string, string> = Object.fromEntries(USERS.map(u => [String(u.id), u.role]));
export const USER_NAMES: Record<string, string> = Object.fromEntries(USERS.map(u => [String(u.id), u.name]));
export const STAFF_NAMES = USERS.filter(u => u.role === 'tim_multimedia').map(u => u.name);

export const APPROVAL_ROLES = ['head_dm', 'manager_smbd'];
export const CREATOR_ROLES = ['tim_multimedia', 'head_dm', 'manager_smbd'];

// Status yang tampil sama dengan sistem asli: cukup "Pending Approval" / "Rejected".
// Key internal tetap membedakan fase (ide / pengerjaan) dan tahapnya.
const PENDING_COLOR = 'bg-amber-100 text-amber-800 ring-1 ring-amber-300';
const REJECTED_COLOR = 'bg-red-100 text-red-700 ring-1 ring-red-200';

export const STATUSES: { key: string; label: string; color: string }[] = [
  { key: 'pending_ide_head_dm',  label: 'Pending Approval', color: PENDING_COLOR },
  { key: 'pending_ide_manager',  label: 'Pending Approval', color: PENDING_COLOR },
  { key: 'rejected_ide_head_dm', label: 'Rejected',         color: REJECTED_COLOR },
  { key: 'rejected_ide_manager', label: 'Rejected',         color: REJECTED_COLOR },
  { key: 'to_do',                label: 'To-Do',                          color: 'bg-slate-100 text-slate-500 ring-1 ring-slate-200' },
  { key: 'on_progress',          label: 'On Progress',                    color: 'bg-blue-100 text-blue-700 ring-1 ring-blue-200' },
  { key: 'pending_head_dm',      label: 'Pending Approval', color: PENDING_COLOR },
  { key: 'rejected_head_dm',     label: 'Rejected',         color: REJECTED_COLOR },
  { key: 'pending_manager_smbd', label: 'Pending Approval', color: PENDING_COLOR },
  { key: 'rejected_manager_smbd', label: 'Rejected',        color: REJECTED_COLOR },
  { key: 'waiting_publish',      label: 'Waiting Publish',                color: 'bg-violet-100 text-violet-700 ring-1 ring-violet-200' },
  { key: 'done',                 label: 'Done',                           color: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200' },
  { key: 'cancelled',            label: 'Cancelled',                      color: 'bg-slate-200 text-slate-600 ring-1 ring-slate-300' },
  { key: 'taken_down',           label: 'Taken Down',                     color: 'bg-slate-700 text-white ring-1 ring-slate-800' },
];
export const STATUS_LABELS: Record<string, string> = Object.fromEntries(STATUSES.map(s => [s.key, s.label]));

export const PENDING_IDE = ['pending_ide_head_dm', 'pending_ide_manager'];
export const REJECTED_IDE = ['rejected_ide_head_dm', 'rejected_ide_manager'];
export const PENDING_HASIL = ['pending_head_dm', 'pending_manager_smbd'];
export const REJECTED_HASIL = ['rejected_head_dm', 'rejected_manager_smbd'];

export type Fase = 'ide' | 'hasil';
export const STAGES: Record<string, { fase: Fase; tahap: number; role: string; rejected: string; next: string }> = {
  pending_ide_head_dm:  { fase: 'ide',   tahap: 1, role: 'head_dm',      rejected: 'rejected_ide_head_dm',  next: 'pending_ide_manager' },
  pending_ide_manager:  { fase: 'ide',   tahap: 2, role: 'manager_smbd', rejected: 'rejected_ide_manager',  next: 'to_do' },
  pending_head_dm:      { fase: 'hasil', tahap: 1, role: 'head_dm',      rejected: 'rejected_head_dm',      next: 'pending_manager_smbd' },
  pending_manager_smbd: { fase: 'hasil', tahap: 2, role: 'manager_smbd', rejected: 'rejected_manager_smbd', next: 'waiting_publish' },
};
export const TAHAP_LABELS: Record<number, string> = { 1: 'Head Digital Marketing', 2: 'MANAGER PROMO & MARKETING' };

export function stepTitle(fase: Fase, tahap: number): string {
  return `Approval ${fase === 'ide' ? 'Ide' : 'Pengerjaan'} - Tahap ${tahap}: ${TAHAP_LABELS[tahap]}`;
}

/** Judul tahap dari status: tahap yang sedang menunggu, atau tahap yang menolak. */
export function statusStepTitle(status: string): string | null {
  const stage = STAGES[status] ?? Object.values(STAGES).find(s => s.rejected === status);
  return stage ? stepTitle(stage.fase, stage.tahap) : null;
}

/** Status awal ide, tergantung siapa yang mengajukan. */
export function initialIdeStatus(role: string): string {
  if (role === 'manager_smbd') return 'to_do';
  if (role === 'head_dm') return 'pending_ide_manager';
  return 'pending_ide_head_dm';
}

/** Ide ditolak: hanya pengajunya. Sudah disetujui: hanya Head dan Manager. Sedang direview: tidak ada. */
export function canEditKonten(status: string, role: string, isCreator: boolean): boolean {
  if (REJECTED_IDE.includes(status)) return isCreator;
  if (PENDING_IDE.includes(status)) return false;
  return APPROVAL_ROLES.includes(role) && !['done', 'cancelled', 'taken_down'].includes(status);
}

export function canDeleteKonten(role: string): boolean {
  return APPROVAL_ROLES.includes(role);
}

export function canCancelKonten(status: string, role: string): boolean {
  return APPROVAL_ROLES.includes(role) && !['done', 'cancelled', 'taken_down'].includes(status);
}
