import type { ReactNode } from 'react';
import { fmtSisaProduksi } from '@/lib/pause';
import { fmtWib } from '@/lib/sla';

/** Jenis permintaan yang tampil di menu Approval. Tambah jenis baru (Reschedule) di sini. */
export type RequestType = 'approval_konten' | 'pause' | 'reschedule';

type RequestTypeDef = {
  label: string;
  badgeCls: string;
  /** Area detail khusus jenis permintaan; null bila tidak ada detail. */
  renderDetails: (item: unknown) => ReactNode;
};

/** Item permintaan Pause pada menu Approval (dari GET /api/pause). */
export type PauseRequestItem = {
  id: number;
  alasan: string;
  pic_nama: string | null;
  status: string;
  sisa_menit_saat_ini: number | null;
};

/** Item permintaan Reschedule pada menu Approval (dari GET /api/reschedule). */
export type RescheduleSisi = { id: number; label: string; jam_lama: string; jam_baru: string };
export type RescheduleRequestItem = {
  id: number;
  alasan: string;
  requester_nama: string | null;
  status: string;
  konten_a: RescheduleSisi;
  konten_b: RescheduleSisi;
};

export const REQUEST_TYPES: Record<RequestType, RequestTypeDef> = {
  approval_konten: {
    label: 'Approval Konten',
    badgeCls: 'bg-blue-50 text-blue-700 border border-blue-100',
    renderDetails: () => null,
  },
  pause: {
    label: 'Pause',
    badgeCls: 'bg-amber-50 text-amber-700 border border-amber-100',
    renderDetails: item => {
      const p = item as PauseRequestItem;
      return (
        <div className="text-xs max-w-[220px]">
          <span className="block text-slate-700">Alasan: {p.alasan}</span>
          <span className="block text-slate-400">
            Sisa waktu produksi: {p.sisa_menit_saat_ini === null ? '-' : fmtSisaProduksi(p.sisa_menit_saat_ini)}
          </span>
        </div>
      );
    },
  },
  reschedule: {
    label: 'Reschedule',
    badgeCls: 'bg-violet-50 text-violet-700 border border-violet-100',
    renderDetails: item => {
      const r = item as RescheduleRequestItem;
      return (
        <div className="text-xs max-w-[280px] space-y-1">
          <span className="block text-slate-500">Diajukan {r.requester_nama ?? '-'}. Alasan: {r.alasan}</span>
          {[r.konten_a, r.konten_b].map(s => (
            <span key={s.id} className="block text-slate-700">
              {s.label}
              <span className="block text-slate-400">{fmtWib(s.jam_lama)} {'->'} <strong className="text-slate-700">{fmtWib(s.jam_baru)}</strong></span>
            </span>
          ))}
        </div>
      );
    },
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
