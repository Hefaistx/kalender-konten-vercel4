export type Filter = { bulan: string; tahun: string; dari: string; sampai: string; pic: string };
export const NO_FILTER: Filter = { bulan: '', tahun: '', dari: '', sampai: '', pic: '' };
export const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export const qsOf = (f: Filter) => {
  const qs = new URLSearchParams();
  (Object.keys(f) as (keyof Filter)[]).forEach(k => { if (f[k]) qs.set(k, f[k]); });
  return qs.toString();
};

export const fmtPct = (v: number | null) => (v === null ? '-' : `${String(v).replace('.', ',')}%`);

export function periodeLabel(f: Filter) {
  const p: string[] = [];
  if (f.bulan) p.push(BULAN[Number(f.bulan) - 1]);
  if (f.tahun) p.push(f.tahun);
  if (f.dari || f.sampai) p.push(`${f.dari || '...'} s/d ${f.sampai || '...'}`);
  return p.length ? p.join(' ') : 'Semua Periode';
}
