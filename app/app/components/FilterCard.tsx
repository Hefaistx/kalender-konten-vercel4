'use client';

import { useState } from 'react';

/**
 * Kartu filter mengikuti pola repo Laravel: card berjudul "Filter - ..." dengan tombol +/- di kanan,
 * tertutup secara default, isinya form dropdown berlabel dengan tombol Terapkan dan Reset.
 */
export function FilterCard({
  title,
  children,
  onApply,
  onReset,
}: {
  title: string;
  children: React.ReactNode;
  onApply: () => void;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          aria-label={open ? 'Tutup filter' : 'Buka filter'}
          className="w-7 h-7 flex items-center justify-center rounded border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
            {open ? <path strokeLinecap="round" d="M5 12h14" /> : <path strokeLinecap="round" d="M12 5v14M5 12h14" />}
          </svg>
        </button>
      </div>
      {open && (
        <form
          onSubmit={e => { e.preventDefault(); onApply(); }}
          className="px-4 pb-4 pt-3 border-t border-slate-100"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">{children}</div>
          <div className="flex gap-2 mt-4">
            <button type="submit" className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 cursor-pointer">Terapkan</button>
            <button type="button" onClick={onReset} className="px-4 py-2 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer">Reset</button>
          </div>
        </form>
      )}
    </div>
  );
}

const control = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white text-slate-700';

export function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-slate-500 mb-1">{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)} className={control}>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

export function DateField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold text-slate-500 mb-1">{label}</span>
      <input type="date" value={value} onChange={e => onChange(e.target.value)} className={control} />
    </label>
  );
}

/** Tab bergaya nav-pills justified seperti halaman monitoring di repo. */
export function PillTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3">
      <div className="flex gap-2 overflow-x-auto">
        {tabs.map(t => {
          const on = t.id === value;
          return (
            <button
              key={t.id}
              onClick={() => onChange(t.id)}
              className={`flex-1 whitespace-nowrap px-4 py-2 text-sm rounded-lg cursor-pointer transition-colors ${on ? 'bg-blue-600 text-white font-semibold' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              {t.label}
              {t.count !== undefined && <>{' '}</>}
              {t.count !== undefined && (
                <span className={`ml-1.5 text-[11px] px-1.5 py-0.5 rounded-full ${on ? 'bg-white/25 text-white' : 'bg-slate-100 text-slate-500'}`}>{t.count}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
