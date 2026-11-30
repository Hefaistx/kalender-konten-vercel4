// Status tayang konten (hanya soal jam tayang) dan ringkasan tahap yang Over, dipakai Monitoring dan Approval.
import { STATUS_TAYANG_LABEL, fmtDurasi } from '@/lib/sla';

export type Tayang = 'tepat_waktu' | 'terlambat' | 'diperkirakan_terlambat' | 'berjalan';
export type TahapTerlambat = { tahap: string; label: string; attempt: number; over_menit: number; berjalan: boolean; dijeda?: boolean };

export const STATUS_TAYANG: Record<Tayang, { label: string; cls: string }> = {
  tepat_waktu: { label: STATUS_TAYANG_LABEL.tepat_waktu, cls: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200' },
  terlambat: { label: STATUS_TAYANG_LABEL.terlambat, cls: 'bg-red-100 text-red-700 ring-1 ring-red-200' },
  diperkirakan_terlambat: { label: STATUS_TAYANG_LABEL.diperkirakan_terlambat, cls: 'bg-amber-100 text-amber-700 ring-1 ring-amber-200' },
  berjalan: { label: STATUS_TAYANG_LABEL.berjalan, cls: 'bg-blue-100 text-blue-700 ring-1 ring-blue-200' },
};

export function StatusTayangChip({ chip }: { chip: Tayang }) {
  return <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${STATUS_TAYANG[chip].cls}`}>{STATUS_TAYANG[chip].label}</span>;
}

/** Ringkas tahap Over, misalnya "Produksi +20 menit". Tahap yang belum selesai diberi tanda "berjalan". */
export const terlambatText = (o: TahapTerlambat) =>
  `${o.label}${o.attempt > 1 && o.tahap !== 'unggah' ? ` (#${o.attempt})` : ''} +${fmtDurasi(o.over_menit)}${o.dijeda ? ' (dijeda)' : o.berjalan ? ' (berjalan)' : ''}`;
