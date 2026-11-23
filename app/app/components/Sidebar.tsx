'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { USER_ROLES as ROLES_BY_ID } from '@/lib/pic-utils';
import SimClock from './SimClock';

const USERS = [
  { id: 1, name: 'Anggri Nugroho',  label: 'Tim Multimedia',        initials: 'AG', color: 'bg-blue-500' },
  { id: 2, name: 'Rahmat',          label: 'Tim Sosmed',            initials: 'RH', color: 'bg-emerald-500' },
  { id: 3, name: 'Arif Hendrawan',  label: 'Tim Multimedia',        initials: 'AH', color: 'bg-violet-500' },
  { id: 4, name: 'Fadli Hartanto',     label: 'Manager BDSM',          initials: 'FH', color: 'bg-amber-500' },
  { id: 5, name: 'Ridlo S. Nugroho',   label: 'Head Multimedia',       initials: 'RN', color: 'bg-rose-500' },
  { id: 6, name: 'Saskia Ekky',        label: 'Head Digital Marketing', initials: 'SE', color: 'bg-cyan-600' },
  { id: 7, name: 'Ikhlash Agus Saputro', label: 'Tim Multimedia',        initials: 'IK', color: 'bg-teal-500' },
  { id: 8, name: 'Galih Rian',      label: 'Tim Multimedia',        initials: 'GR', color: 'bg-orange-500' },
];

const roleOf = (id: number | null) => (id ? ROLES_BY_ID[String(id)] ?? '' : '');

const APPROVAL_ROLES = ['head_multimedia', 'head_dm', 'manager_smbd'];

type SubMenu = { label: string; href: string; active: boolean };

/** Menu induk yang bisa dibuka-tutup dan memuat sub menu; terbuka otomatis saat halaman anaknya sedang dibuka. */
function MenuInduk({ label, icon, open, aktif, onToggle, items }: {
  label: string; icon: React.ReactNode; open: boolean; aktif: boolean; onToggle: () => void; items: SubMenu[];
}) {
  return (
    <div className="mb-6">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-2.5 px-5 py-2 text-sm font-semibold transition-all cursor-pointer ${
          aktif ? 'text-blue-700' : 'text-slate-700 hover:text-slate-900 hover:bg-slate-50'
        }`}
      >
        <span className="flex items-center gap-2.5">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>{icon}</svg>
          {label}
        </span>
        <svg className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && items.map(item => (
        <Link
          key={item.href}
          href={item.href}
          className={`flex items-center gap-2.5 pl-12 pr-5 py-2 text-sm transition-all ${
            item.active
              ? 'text-blue-700 bg-blue-50 font-semibold border-r-2 border-blue-600'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          {item.label}
        </Link>
      ))}
    </div>
  );
}

export default function Sidebar() {
  const pathname = usePathname();
  const [activeId, setActiveId] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [notifCount, setNotifCount] = useState(0);
  const [masterManual, setMasterManual] = useState<boolean | null>(null);
  const [monitoringManual, setMonitoringManual] = useState<boolean | null>(null);
  const [kalenderManual, setKalenderManual] = useState<boolean | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stored = localStorage.getItem('active_user_id');
    if (stored) setActiveId(Number(stored));
  }, []);

  useEffect(() => {
    if (!activeId) { setNotifCount(0); return; }
    let cancelled = false;
    const load = () =>
      fetch(`/api/sla/notifications?user_id=${activeId}`, { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : []))
        .then((rows: unknown) => { if (!cancelled && Array.isArray(rows)) setNotifCount(rows.length); })
        .catch(() => {});
    load();
    const t = setInterval(load, 30_000);
    window.addEventListener('clock-changed', load);
    window.addEventListener('konten-changed', load);
    return () => {
      cancelled = true;
      clearInterval(t);
      window.removeEventListener('clock-changed', load);
      window.removeEventListener('konten-changed', load);
    };
  }, [activeId]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  function login(id: number) {
    localStorage.setItem('active_user_id', String(id));
    setActiveId(id);
    setOpen(false);
    window.dispatchEvent(new Event('user-changed'));
  }

  const active = USERS.find(u => u.id === activeId);
  const activeRole = roleOf(activeId);
  const isApprover = APPROVAL_ROLES.includes(activeRole);
  const NAV = [
    {
      group: 'Service Level',
      items: [
        { label: notifCount > 0 ? `Notifikasi (${notifCount})` : 'Notifikasi', href: '/notifikasi', activePrefix: '/notifikasi' },
      ],
    },
  ];

  // Menu Kalender Konten: Kalender Konten, Daftar Konten, Approval (Head dan Manager BDSM), dan Timeline Produksi
  const kalenderItems: SubMenu[] = [
    { label: 'Kalender Konten', href: '/kalender', active: pathname.startsWith('/kalender') },
    { label: 'Daftar Konten', href: '/konten', active: pathname.startsWith('/konten') },
    ...(isApprover ? [{ label: 'Approval', href: '/tugas', active: pathname.startsWith('/tugas') }] : []),
    { label: 'Timeline Produksi', href: '/timeline', active: pathname.startsWith('/timeline') },
  ];
  const inKalender = kalenderItems.some(i => i.active);
  const kalenderOpen = kalenderManual ?? inKalender;

  // Menu Master: sub menu Setting Akun (semua user) dan Master Waktu Approval (Head dan Manager BDSM)
  const inSla = pathname.startsWith('/master/sla');
  const inMaster = pathname.startsWith('/master');
  const masterItems = [
    { label: 'Setting Akun', href: '/master/akun', active: inMaster && !inSla },
    ...(isApprover ? [{ label: 'Master Waktu Approval', href: '/master/sla/waktu-tahapan', active: inSla }] : []),
  ];
  const masterOpen = masterManual ?? inMaster;

  // Menu Monitoring: sub menu Monitoring SLA dan Monitoring Productivity, di atas grup Service Level
  const monitoringItems: SubMenu[] = [
    { label: 'Monitoring SLA', href: '/monitoring', active: pathname.startsWith('/monitoring') },
    { label: 'Monitoring Productivity', href: '/productivity', active: pathname.startsWith('/productivity') },
  ];
  const inMonitoring = monitoringItems.some(i => i.active);
  const monitoringOpen = monitoringManual ?? inMonitoring;

  return (
    <aside className="w-56 shrink-0 bg-white border-r border-slate-200 h-screen flex flex-col shadow-sm overflow-y-auto">
      {/* Logo */}
      <div className="px-5 pt-6 pb-5 border-b border-slate-100">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center shadow-sm">
            <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <div>
            <p className="font-bold text-slate-800 text-sm leading-tight">Kalender Konten</p>
            <p className="text-xs text-slate-400 leading-tight">Content Workflow</p>
          </div>
        </Link>
      </div>

      {/* Nav */}
      <nav className="flex-1 py-5 overflow-y-auto">
        <MenuInduk
          label="Master"
          icon={<path strokeLinecap="round" strokeLinejoin="round" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" />}
          open={masterOpen}
          aktif={inMaster}
          onToggle={() => setMasterManual(!masterOpen)}
          items={masterItems}
        />

        <MenuInduk
          label="Kalender Konten"
          icon={<path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />}
          open={kalenderOpen}
          aktif={inKalender}
          onToggle={() => setKalenderManual(!kalenderOpen)}
          items={kalenderItems}
        />

        <MenuInduk
          label="Monitoring"
          icon={<path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />}
          open={monitoringOpen}
          aktif={inMonitoring}
          onToggle={() => setMonitoringManual(!monitoringOpen)}
          items={monitoringItems}
        />

        {NAV.map(section => (
          <div key={section.group} className="mb-6">
            <p className="px-5 mb-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">
              {section.group}
            </p>
            {section.items.map(item => {
              const isActive = pathname === item.href || pathname.startsWith(item.activePrefix + '/') || pathname === item.activePrefix;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 px-5 py-2 text-sm transition-all ${
                    isActive
                      ? 'text-blue-700 bg-blue-50 font-semibold border-r-2 border-blue-600'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <SimClock />

      {/* User Switcher Dropdown */}
      <div className="border-t border-slate-100 p-4" ref={dropdownRef}>
        <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Simulasi Login</p>
        <div className="relative">
          <button
            onClick={() => setOpen(o => !o)}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl transition-colors text-left"
          >
            {active ? (
              <>
                <div className={`w-8 h-8 rounded-lg ${active.color} flex items-center justify-center shrink-0`}>
                  <span className="text-white text-xs font-bold">{active.initials}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-800 truncate">{active.name}</p>
                  <p className="text-xs text-slate-400 truncate">{active.label}</p>
                </div>
              </>
            ) : (
              <>
                <div className="w-8 h-8 rounded-lg bg-slate-200 flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </div>
                <div className="flex-1">
                  <p className="text-sm text-slate-500">Pilih user...</p>
                </div>
              </>
            )}
            <svg className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {open && (
            <div className="absolute bottom-full left-0 right-0 mb-2 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-50">
              {USERS.map(u => (
                <button
                  key={u.id}
                  onClick={() => login(u.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-slate-50 ${
                    activeId === u.id ? 'bg-blue-50' : ''
                  }`}
                >
                  <div className={`w-8 h-8 rounded-lg ${u.color} flex items-center justify-center shrink-0`}>
                    <span className="text-white text-xs font-bold">{u.initials}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-800">{u.name}</p>
                    <p className="text-xs text-slate-400">{u.label}</p>
                  </div>
                  {activeId === u.id && (
                    <svg className="w-4 h-4 text-blue-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
