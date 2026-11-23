'use client';

import { useEffect, useState } from 'react';
import { fmtWib } from '@/lib/sla';

type Kandidat = { id: number; label: string; jam_tayang: string };

/** Formulir Head: pilih konten pasangan dan alasan untuk menukar Jam Tayang (Reschedule). */
export default function RescheduleForm({
  kontenId, userId, onDone, onCancel,
}: { kontenId: number; userId: string; onDone: () => void; onCancel: () => void }) {
  const [kandidat, setKandidat] = useState<Kandidat[]>([]);
  const [pilih, setPilih] = useState('');
  const [alasan, setAlasan] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch(`/api/reschedule/kandidat?konten_id=${kontenId}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : []))
      .then(d => setKandidat(Array.isArray(d) ? d : []))
      .catch(() => setKandidat([]));
  }, [kontenId]);

  async function kirim() {
    setError('');
    setLoading(true);
    const res = await fetch('/api/reschedule', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, konten_a_id: kontenId, konten_b_id: Number(pilih), alasan }),
    });
    setLoading(false);
    if (!res.ok) { setError((await res.json()).error ?? 'Gagal mengajukan Reschedule'); return; }
    onDone();
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 max-w-xl">
      <p className="text-sm font-semibold text-slate-800">Ajukan Reschedule (tukar Jam Tayang)</p>
      <select value={pilih} onChange={e => setPilih(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm">
        <option value="">Pilih konten yang ditukar...</option>
        {kandidat.map(k => <option key={k.id} value={k.id}>{k.label} - {fmtWib(k.jam_tayang)}</option>)}
      </select>
      <textarea value={alasan} onChange={e => setAlasan(e.target.value)} rows={2} placeholder="Alasan (wajib)"
        className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
      {error && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      <div className="flex gap-2">
        <button onClick={kirim} disabled={loading || !pilih || !alasan.trim()}
          className="px-4 py-2 text-sm font-semibold rounded-lg bg-violet-600 hover:bg-violet-700 text-white disabled:opacity-50 cursor-pointer">
          {loading ? 'Mengirim...' : 'Ajukan'}
        </button>
        <button onClick={onCancel} className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-slate-700 cursor-pointer">Batal</button>
      </div>
    </div>
  );
}
