const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  belum_ada_jam_tayang: { label: 'Belum Ada Jam Tayang', color: 'bg-slate-200 text-slate-700' },
  menunggu_plotting: { label: 'Menunggu Plotting', color: 'bg-sky-200 text-sky-950' },
  to_do: { label: 'To-Do', color: 'bg-slate-200 text-slate-700' },
  on_progress: { label: 'On Progress', color: 'bg-blue-600 text-white' },
  pending_head_multimedia: { label: 'Pending Head Multimedia', color: 'bg-amber-300 text-indigo-950' },
  rejected_head_multimedia: { label: 'Rejected - Head Multimedia', color: 'bg-red-600 text-white' },
  pending_head_dm: { label: 'Pending Head Digital Marketing', color: 'bg-amber-300 text-indigo-950' },
  rejected_head_dm: { label: 'Rejected - Head Digital Marketing', color: 'bg-red-600 text-white' },
  pending_manager_smbd: { label: 'Pending Manager BDSM', color: 'bg-amber-300 text-indigo-950' },
  rejected_manager_smbd: { label: 'Rejected - Manager BDSM', color: 'bg-red-600 text-white' },
  waiting_publish: { label: 'Waiting Publish', color: 'bg-violet-600 text-white' },
  done: { label: 'Done', color: 'bg-emerald-600 text-white' },
  taken_down: { label: 'Taken Down', color: 'bg-slate-700 text-white' },
  cancelled: { label: 'Cancelled', color: 'bg-slate-400 text-white' },
};

export const statusLabel = (status: string) => STATUS_CONFIG[status]?.label ?? status;

// Status yang menunggu approval, dengan penomoran tahap seperti di sistem asli
const TAHAP_APPROVAL: Record<string, { tahap: number; peran: string }> = {
  pending_head_multimedia: { tahap: 1, peran: 'Head Multimedia' },
  pending_head_dm: { tahap: 2, peran: 'Head Digital Marketing' },
  pending_manager_smbd: { tahap: 3, peran: 'Manager BDSM' },
};

export const BADGE_DASAR = 'inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold whitespace-nowrap';

/** `detail` (untuk tabel): status yang menunggu approval tampil sebagai "Tahap N: peran" dengan peran di bawahnya. */
export default function StatusBadge({ status, detail = false }: { status: string; detail?: boolean }) {
  const cfg = STATUS_CONFIG[status] ?? { label: status, color: 'bg-slate-200 text-slate-700' };
  const approval = detail ? TAHAP_APPROVAL[status] : undefined;
  const badge = (
    <span className={`${BADGE_DASAR} ${cfg.color}`}>
      {approval ? `Tahap ${approval.tahap}: ${approval.peran}` : cfg.label}
    </span>
  );
  if (!approval) return badge;
  return (
    <span className="flex flex-col items-start gap-1">
      {badge}
      <span className="text-xs text-slate-500 whitespace-nowrap">{approval.peran}</span>
    </span>
  );
}
