'use client';

/** Tombol Unduh Excel dan Unduh PDF (cetak halaman), diletakkan di pojok kanan atas judul halaman. */
export default function ExportButtons({ onExcel }: { onExcel: () => void | Promise<void> }) {
  return (
    <div className="flex gap-2 shrink-0 print:hidden">
      <button type="button" onClick={() => onExcel()} className="px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer">Unduh Excel</button>
      <button type="button" onClick={() => window.print()} className="px-4 py-2 text-sm font-medium rounded-lg bg-slate-700 text-white hover:bg-slate-800 cursor-pointer">Unduh PDF</button>
    </div>
  );
}
