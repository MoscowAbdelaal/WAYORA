'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useToast } from './toast';

export function RouteNotice() {
  const router = useRouter();
  const { notify } = useToast();
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.pathname === '/' && url.searchParams.get('notice') === 'account-deactivated') {
      notify('Your account has been deactivated. You have been signed out.', 'success');
      router.replace('/');
    }
  }, [notify, router]);
  return null;
}
