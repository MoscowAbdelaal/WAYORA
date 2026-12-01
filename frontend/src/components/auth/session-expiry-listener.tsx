'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from './auth-provider';

export function SessionExpiryListener() {
  const { user, refresh } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    function onExpired() {
      if (!user) return;
      void refresh().then((current) => {
        if (!current) router.replace(`/login?notice=session-expired&next=${encodeURIComponent(pathname || '/')}`);
      });
    }
    window.addEventListener('wayora:session-expired', onExpired);
    return () => window.removeEventListener('wayora:session-expired', onExpired);
  }, [pathname, refresh, router, user]);
  return null;
}
