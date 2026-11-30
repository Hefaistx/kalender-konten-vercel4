'use client';

// Modal pengganti window.alert, window.confirm, dan window.prompt.
// Pakai: const { dialog, konfirmasi, info, isian } = useDialog(); lalu render {dialog} di halaman.
import { useCallback, useState } from 'react';

type Opsi = {
  judul: string;
  pesan?: string;
  tombol?: string;
  bahaya?: boolean; // tombol utama merah untuk aksi yang menghapus, membatalkan, atau menolak
};

type Terbuka = Opsi & {
  jenis: 'konfirmasi' | 'info' | 'isian';
  label?: string;
  selesai: (hasil: string | null) => void;
};

export function useDialog() {
  const [terbuka, setTerbuka] = useState<Terbuka | null>(null);

  const buka = useCallback((d: Omit<Terbuka, 'selesai'>) => new Promise<string | null>(resolve => {
    setTerbuka({ ...d, selesai: hasil => { setTerbuka(null); resolve(hasil); } });
  }), []);

  /** true bila disetujui; false bila Batal, Esc, atau klik di luar. */
  const konfirmasi = useCallback(async (o: Opsi) => (await buka({ ...o, jenis: 'konfirmasi' })) !== null, [buka]);

  const info = useCallback(async (judul: string, pesan: string) => { await buka({ jenis: 'info', judul, pesan }); }, [buka]);

  /** Teks isian (boleh kosong); null bila ditutup, artinya aksinya dibatalkan. */
  const isian = useCallback((o: Opsi & { label: string }) => buka({ ...o, jenis: 'isian' }), [buka]);

  const dialog = terbuka ? <Dialog d={terbuka} /> : null;
  return { dialog, konfirmasi, info, isian };
}

function Dialog({ d }: { d: Terbuka }) {
  const [teks, setTeks] = useState('');
  const batal = () => d.selesai(d.jenis === 'info' ? '' : null);

  return (
    <div className="fixed inset-0 !m-0 z-50 flex items-center justify-center p-4 print:hidden" onKeyDown={e => { if (e.key === 'Escape') batal(); }}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" onClick={batal} />
      <div role={d.jenis === 'isian' ? 'dialog' : 'alertdialog'} aria-modal="true" aria-labelledby="dialog-judul"
        className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 text-left normal-case">
        <h2 id="dialog-judul" className="text-base font-bold text-slate-900">{d.judul}</h2>
        {d.pesan && <p className="text-sm text-slate-600 whitespace-pre-line mt-2">{d.pesan}</p>}
        {d.jenis === 'isian' && (
          <label className="block mt-4 text-sm font-medium text-slate-700">
            {d.label}
            <textarea autoFocus rows={3} value={teks} onChange={e => setTeks(e.target.value)}
              className="mt-1.5 w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm font-normal bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
          </label>
        )}
        <div className="flex gap-2 justify-end mt-5">
          {d.jenis !== 'info' && (
            // pada konfirmasi, fokus awal di Batal agar Enter tidak langsung menjalankan aksi
            <button autoFocus={d.jenis === 'konfirmasi'} onClick={batal}
              className="px-4 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors">
              Batal
            </button>
          )}
          <button autoFocus={d.jenis === 'info'} onClick={() => d.selesai(teks.trim())}
            className={`px-4 py-2 text-sm font-semibold rounded-lg text-white cursor-pointer transition-colors ${d.bahaya ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`}>
            {d.tombol ?? (d.jenis === 'info' ? 'Mengerti' : 'Ya, lanjutkan')}
          </button>
        </div>
      </div>
    </div>
  );
}
