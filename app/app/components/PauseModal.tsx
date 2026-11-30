'use client';

import { useState } from 'react';

/** Modal PIC untuk mengajukan Pause dengan alasan. */
export default function PauseModal({
  kontenId, userId, judul, onDone, onClose,
}: { kontenId: number; userId: string; judul: string; onDone: () => void; onClose: () => void }) {
  const [alasan, setAlasan] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function kirim() {
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`/api/konten/${kontenId}/pause`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: userId, alasan: alasan.trim() }),
      });
      if (!res.ok) { setError((await res.json().catch(() => ({}))).error ?? 'Gagal mengajukan Pause'); return; }
      onDone();
    } catch {
      setError('Gagal mengajukan Pause. Periksa koneksi lalu coba lagi.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 !m-0 z-50 flex items-center justify-center p-4 print:hidden">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="pause-judul" className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 text-left">
        <h2 id="pause-judul" className="text-base font-bold text-slate-900">Ajukan Pause</h2>
        <p className="text-sm text-slate-500 mt-1 mb-4">{judul}</p>
        {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-3">{error}</p>}
        <label htmlFor="pause-alasan" className="block text-sm font-medium text-slate-700 mb-1.5">
          Alasan Pause <span className="text-red-500">*</span>
        </label>
        <textarea
          id="pause-alasan"
          autoFocus
          rows={3}
          value={alasan}
          onChange={e => setAlasan(e.target.value)}
          placeholder="Contoh: diminta mengerjakan materi urgent"
          className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
        />
        <p className="text-xs text-slate-500 mt-2 mb-4">
          Perlu disetujui Head Multimedia lalu Manager BDSM. Selama menunggu persetujuan, waktu produksi tetap berjalan.
        </p>
        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors">
            Batal
          </button>
          <button
            onClick={kirim}
            disabled={loading || !alasan.trim()}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            {loading ? 'Mengirim...' : 'Ajukan Pause'}
          </button>
        </div>
      </div>
    </div>
  );
}
