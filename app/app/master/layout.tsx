'use client';

import Link from 'next/link';
import { useAksesMaster } from '@/lib/use-akses-master';

export default function MasterLayout({ children }: { children: React.ReactNode }) {
  const boleh = useAksesMaster();
  if (boleh === null) return null;
  if (boleh) return <>{children}</>;
  return (
    <div className="max-w-lg bg-white border border-slate-200 rounded-xl shadow-sm p-6">
      <h1 className="text-lg font-bold text-slate-900">Tidak ada akses</h1>
      <p className="text-sm text-slate-500 mt-1">
        Menu Master hanya untuk Head Multimedia, Head Digital Marketing, dan Manager BDSM.
      </p>
      <Link href="/konten" className="inline-block mt-4 text-sm text-blue-600 hover:underline">Ke Daftar Konten</Link>
    </div>
  );
}
