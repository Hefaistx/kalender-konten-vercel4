'use client';

import Link from 'next/link';
import { useAksesMaster } from '@/lib/use-akses-master';

export default function KartuMaster() {
  if (!useAksesMaster()) return null;
  return (
    <Link
      href="/master/akun"
      className="flex items-center justify-between p-4 bg-white border border-gray-200 rounded-xl hover:border-blue-300 hover:shadow-sm transition-all group"
    >
      <div>
        <p className="font-medium text-gray-800 group-hover:text-blue-700">Master Data</p>
        <p className="text-xs text-gray-400 mt-0.5">Kelola akun, platform, jenis konten, target insight</p>
      </div>
      <span className="text-gray-300 group-hover:text-blue-400">→</span>
    </Link>
  );
}
