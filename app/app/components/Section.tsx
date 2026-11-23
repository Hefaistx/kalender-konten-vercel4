// Pola section halaman detail konten: kartu ber-header (ikon + judul) dan pasangan label-nilai.

export function Section({ title, icon, children, right }: { title: string; icon: React.ReactNode; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-100">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <span className="text-blue-500">{icon}</span>
          {title}
        </h2>
        {right}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

export function Detail({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <p className="text-slate-400 text-xs uppercase tracking-wide font-semibold mb-1">{label}</p>
      <p className="text-slate-800 font-medium text-sm">{value || '-'}</p>
    </div>
  );
}

/** Kotak abu-abu untuk teks panjang (referensi, materi). */
export function TextBox({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="bg-slate-50 border border-slate-100 rounded-lg p-3.5">
      <p className="text-slate-400 text-xs uppercase tracking-wide font-semibold mb-1.5">{label}</p>
      <p className="text-sm text-slate-700 whitespace-pre-wrap break-words">{value?.trim() || '-'}</p>
    </div>
  );
}
