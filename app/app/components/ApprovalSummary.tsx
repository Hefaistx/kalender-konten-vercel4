'use client';

import { Fragment, useState } from 'react';

export type Snapshot = Record<string, string> | null;
export type Attempt = {
  id: string; approved: boolean; note: string; link?: string; foto?: string | null;
  snapshot?: Snapshot; at: string; by: string; byPosition: string;
};
export type Stage = { tahap: number; role: string; names: string; status: string; color: string; attempts: Attempt[] };

const LEBAR_PENUH = ['Referensi', 'Materi', 'Catatan'];

export function SnapshotPanel({ snapshot }: { snapshot: Record<string, string> }) {
  return (
    <div className="border border-slate-200 rounded-lg bg-white p-3 mt-2 text-left">
      <p className="text-xs font-semibold text-slate-800 mb-2">Data konten saat ditolak</p>
      <div className="grid gap-x-4 gap-y-2.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}>
        {Object.entries(snapshot).map(([label, value]) => (
          <div key={label} className={`min-w-0 ${LEBAR_PENUH.includes(label) ? 'col-span-full' : ''}`}>
            <p className="text-[11px] text-slate-400">{label}</p>
            <p className="text-xs text-slate-800 whitespace-pre-line break-words">{value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SnapshotButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 border border-blue-300 rounded px-2 py-0.5 hover:bg-blue-50 cursor-pointer">
      {open ? 'Sembunyikan data' : 'Lihat data yang ditolak'}
    </button>
  );
}

const ditolak = (s: Stage) => s.attempts.filter(a => !a.approved).length;

export default function ApprovalSummary({ stages, formatDate }: { stages: Stage[]; formatDate: (s: string) => string }) {
  const [openStage, setOpenStage] = useState<number | null>(null);
  const [openData, setOpenData] = useState<string | null>(null);

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-blue-50 text-slate-700 text-left text-xs uppercase tracking-wide">
            <th className="px-3 py-2 w-20">Tahap</th>
            <th className="px-3 py-2">Approval</th>
            <th className="px-3 py-2 text-center">Total Ditolak</th>
            <th className="px-3 py-2 text-center">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {stages.map(s => {
            const open = openStage === s.tahap;
            return (
              <Fragment key={s.tahap}>
                <tr onClick={() => setOpenStage(open ? null : s.tahap)} className="cursor-pointer hover:bg-slate-50">
                  <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{open ? '▾' : '▸'} Tahap {s.tahap}</td>
                  <td className="px-3 py-2.5">
                    <span className="font-semibold text-slate-800 block">{s.role}</span>
                    <span className="text-xs text-slate-400">{s.names}</span>
                  </td>
                  <td className={`px-3 py-2.5 text-center ${ditolak(s) ? 'text-red-600 font-bold' : 'text-slate-400'}`}>{ditolak(s)}</td>
                  <td className="px-3 py-2.5 text-center">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${s.color}`}>{s.status}</span>
                  </td>
                </tr>
                {open && (
                  <tr>
                    <td colSpan={4} className="p-3 bg-slate-50">
                      <p className="text-xs text-slate-500 mb-2">
                        Total Percobaan: <strong className="text-slate-800">{s.attempts.length}</strong> | Total Ditolak: <strong className="text-slate-800">{ditolak(s)}</strong>
                      </p>
                      {s.attempts.length === 0 ? (
                        <p className="text-xs italic text-slate-400">Belum ada riwayat percobaan pada tahap ini.</p>
                      ) : (
                        <table className="w-full text-xs bg-white rounded-lg">
                          <thead>
                            <tr className="text-slate-400 text-left">
                              <th className="px-2 py-1.5">Percobaan</th><th className="px-2 py-1.5">Hasil</th>
                              <th className="px-2 py-1.5">Catatan / Alasan</th><th className="px-2 py-1.5">Waktu</th><th className="px-2 py-1.5">Oleh</th>
                            </tr>
                          </thead>
                          <tbody>
                            {s.attempts.map((a, i) => (
                              <Fragment key={a.id}>
                                <tr className="border-t border-slate-100 align-top">
                                  <td className="px-2 py-2 text-center">{i + 1}</td>
                                  <td className="px-2 py-2">
                                    <span className={`px-1.5 py-0.5 rounded font-semibold ${a.approved ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
                                      {a.approved ? 'Disetujui' : 'Ditolak'}
                                    </span>
                                  </td>
                                  <td className="px-2 py-2">
                                    <p className="break-words">{a.note || '-'}</p>
                                    {a.link && (
                                      <a href={a.link.startsWith('http') ? a.link : `https://${a.link}`} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline break-all block">{a.link}</a>
                                    )}
                                    {a.foto && <a href={a.foto} target="_blank" rel="noopener noreferrer" className="text-red-600 hover:underline block">Lampiran</a>}
                                    {a.snapshot && <SnapshotButton open={openData === a.id} onClick={() => setOpenData(openData === a.id ? null : a.id)} />}
                                  </td>
                                  <td className="px-2 py-2 text-slate-500">{formatDate(a.at)}</td>
                                  <td className="px-2 py-2"><strong>{a.by}</strong><span className="block text-slate-400">{a.byPosition}</span></td>
                                </tr>
                                {a.snapshot && openData === a.id && (
                                  <tr><td colSpan={5} className="px-2 pb-2"><SnapshotPanel snapshot={a.snapshot} /></td></tr>
                                )}
                              </Fragment>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
