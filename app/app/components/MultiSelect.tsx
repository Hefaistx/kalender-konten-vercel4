'use client';

import { useEffect, useRef, useState } from 'react';

type Option = { value: number; label: string };

/** Dropdown multi-pilih bergaya select2 (multiple): pilihan terpilih tampil sebagai tag di dalam kotak. */
export default function MultiSelect({
  options,
  value,
  onChange,
  placeholder = '-- Pilih --',
}: {
  options: Option[];
  value: number[];
  onChange: (v: number[]) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const selected = options.filter(o => value.includes(o.value));
  const toggle = (v: number) => onChange(value.includes(v) ? value.filter(x => x !== v) : [...value, v]);

  return (
    <div className="relative" ref={ref}>
      <div
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        tabIndex={0}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o => !o); } }}
        className="w-full min-h-[42px] border border-slate-300 rounded-lg px-2 py-1.5 text-sm bg-white flex items-center gap-1.5 flex-wrap cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
      >
        {selected.length === 0 && <span className="px-1 text-slate-400">{placeholder}</span>}
        {selected.map(o => (
          <span key={o.value} className="inline-flex items-center gap-1 bg-blue-50 border border-blue-200 text-blue-800 rounded px-2 py-0.5 text-xs">
            {o.label}
            <button
              type="button"
              aria-label={`Hapus ${o.label}`}
              onClick={e => { e.stopPropagation(); toggle(o.value); }}
              className="text-blue-500 hover:text-blue-800 cursor-pointer leading-none"
            >
              ×
            </button>
          </span>
        ))}
        <svg className={`ml-auto w-4 h-4 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </div>
      {open && (
        <ul role="listbox" aria-multiselectable="true" className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto py-1">
          {options.map(o => {
            const on = value.includes(o.value);
            return (
              <li
                key={o.value}
                role="option"
                aria-selected={on}
                onClick={() => toggle(o.value)}
                className={`px-3 py-2 text-sm cursor-pointer flex items-center justify-between ${on ? 'bg-blue-50 text-blue-800 font-medium' : 'text-slate-700 hover:bg-slate-50'}`}
              >
                {o.label}
                {on && (
                  <svg className="w-4 h-4 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </li>
            );
          })}
          {options.length === 0 && <li className="px-3 py-2 text-sm text-slate-400">Belum ada PIC.</li>}
        </ul>
      )}
    </div>
  );
}
