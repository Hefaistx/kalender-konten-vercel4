'use client';

import { useEffect, useState } from 'react';
import { APPROVAL_ROLES, USER_ROLES } from '@/lib/pic-utils';

/** Menu dan halaman Master hanya untuk Head dan Manager BDSM. null = user aktif belum terbaca. */
export function useAksesMaster(): boolean | null {
  const [boleh, setBoleh] = useState<boolean | null>(null);
  useEffect(() => {
    const read = () => setBoleh(APPROVAL_ROLES.includes(USER_ROLES[localStorage.getItem('active_user_id') ?? ''] ?? ''));
    read();
    window.addEventListener('user-changed', read);
    return () => window.removeEventListener('user-changed', read);
  }, []);
  return boleh;
}
