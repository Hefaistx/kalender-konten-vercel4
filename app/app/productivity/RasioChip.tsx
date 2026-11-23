import { fmtPct } from './helpers';

/** Rasio revisi sebagai chip: di bawah 10% hijau, 10 sampai 15% kuning, di atas 15% merah; tanpa data tampil "-". */
export default function RasioChip({ v, besar = false }: { v: number | null; besar?: boolean }) {
  if (v === null) return <span className="text-slate-400">-</span>;
  const warna = v < 10
    ? 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200'
    : v <= 15
      ? 'bg-amber-100 text-amber-700 ring-1 ring-amber-200'
      : 'bg-red-100 text-red-700 ring-1 ring-red-200';
  return (
    <span className={`inline-flex items-center rounded-full font-semibold whitespace-nowrap ${besar ? 'px-3.5 py-1 text-lg' : 'px-2.5 py-0.5 text-xs'} ${warna}`}>
      {fmtPct(v)}
    </span>
  );
}
