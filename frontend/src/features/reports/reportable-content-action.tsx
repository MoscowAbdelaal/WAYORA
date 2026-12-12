'use client';

import { useAuth } from '../../components/auth/auth-provider';
import type { ReportableContentType } from '../../types/blog';
import { ReportContentPanel } from '../blog/report-content-panel';

export function ReportableContentAction({
  contentType,
  contentId,
  returnPath,
}: {
  contentType: Extract<ReportableContentType, 'review' | 'itinerary'>;
  contentId: string;
  returnPath: string;
}) {
  const { user, loading } = useAuth();
  if (loading || (user && user.role !== 'Registered User')) return null;

  return (
    <ReportContentPanel
      contentType={contentType}
      contentId={contentId}
      isAuthenticated={user?.role === 'Registered User'}
      loginHref={user ? undefined : `/login?next=${encodeURIComponent(returnPath)}`}
      label={contentType === 'review' ? 'Report review' : 'Report itinerary'}
    />
  );
}
