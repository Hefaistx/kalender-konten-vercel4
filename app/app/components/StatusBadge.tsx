import { STATUSES, statusStepTitle } from '@/lib/workflow';

const STATUS_CONFIG = Object.fromEntries(STATUSES.map(s => [s.key, s]));

export default function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_CONFIG[status] ?? { label: status, color: 'bg-slate-100 text-slate-600' };
  const step = statusStepTitle(status);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${cfg.color}`}>
        {cfg.label}
      </span>
      {step && <span className="text-[11px] leading-tight text-slate-500 text-left">{step}</span>}
    </span>
  );
}
