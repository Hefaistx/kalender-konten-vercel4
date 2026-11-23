import type { ReactNode } from 'react';

/** Jenis permintaan yang tampil di menu Approval. Tambah jenis baru (Reschedule, Pause) di sini. */
export type RequestType = 'approval_konten';

type RequestTypeDef = {
  label: string;
  badgeCls: string;
  /** Area detail khusus jenis permintaan; null bila tidak ada detail. */
  renderDetails: (item: unknown) => ReactNode;
};

export const REQUEST_TYPES: Record<RequestType, RequestTypeDef> = {
  approval_konten: {
    label: 'Approval Konten',
    badgeCls: 'bg-blue-50 text-blue-700 border border-blue-100',
    renderDetails: () => null,
  },
};

export function RequestTypeBadge({ type }: { type: RequestType }) {
  const def = REQUEST_TYPES[type];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold whitespace-nowrap ${def.badgeCls}`}>
      {def.label}
    </span>
  );
}

export function RequestDetails({ type, item }: { type: RequestType; item: unknown }) {
  return <>{REQUEST_TYPES[type].renderDetails(item) ?? <span className="text-slate-300">-</span>}</>;
}
