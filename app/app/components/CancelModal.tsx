'use client';

import { useState } from 'react';
import { toast } from './Toast';

export default function CancelModal({ kontenId, userId, ide, onClose, onDone }: {
  kontenId: number; userId: string; ide: boolean; onClose: () => void; onDone: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const nama = ide ? 'Ide' : 'Konten';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return setError('Alasan cancel wajib diisi');
    setLoading(true);
    const res = await fetch(`/api/konten/${kontenId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workflow_status: 'cancelled', user_id: userId, reason }),
    });
    setLoading(false);
    if (!res.ok) return setError((await res.json()).error ?? 'Gagal cancel');
    toast(`${nama} dicancel.`);
    onDone();
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <form onSubmit={submit} className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 text-left">
        <h2 className="text-base font-bold text-slate-900 mb-3">Cancel {nama} Konten</h2>
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-4">
          Status menjadi <strong>Cancelled</strong> dan tidak bisa dikembalikan.
        </p>
        {error && <p className="text-xs text-red-600 mb-2">{error}</p>}
        <label className="block text-sm font-medium text-slate-700 mb-1.5">Alasan Cancel <span className="text-red-500">*</span></label>
        <textarea className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm" rows={4} maxLength={500}
          value={reason} onChange={e => setReason(e.target.value)} autoFocus
          placeholder={`Jelaskan alasan pembatalan ${nama.toLowerCase()} ini...`} />
        <div className="flex gap-2 justify-end mt-4">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm border border-slate-300 rounded-lg text-slate-600 cursor-pointer">Batal</button>
          <button type="submit" disabled={loading} className="px-4 py-2 text-sm font-semibold rounded-lg bg-red-500 hover:bg-red-600 text-white disabled:opacity-50 cursor-pointer">
            {loading ? 'Menyimpan...' : `Ya, Cancel ${nama}`}
          </button>
        </div>
      </form>
    </div>
  );
}
