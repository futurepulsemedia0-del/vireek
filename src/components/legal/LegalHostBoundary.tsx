import { useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { legalNavigation, parseEnabledHosts } from '@/lib/hosts';
import { isNative } from '@/lib/native/platform';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { Suspense } from 'react';

const LegalHubPage = lazy(() => import('@/pages/LegalHubPage').then((m) => ({ default: m.LegalHubPage })));
const ENABLED_HOSTS = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);

/** Client-side half of the legal host routing (the Worker handles direct loads). No-op while the host is off. */
export function LegalHostBoundary({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const decision = isNative()
    ? ({ action: 'stay' } as const)
    : legalNavigation(window.location.hostname, pathname, search, hash, ENABLED_HOSTS);
  const target = decision.action === 'leave' ? decision.url : null;

  useEffect(() => {
    // replace(): the Back button must not bounce between the two origins.
    if (target) window.location.replace(target);
  }, [target]);

  if (decision.action === 'leave') return null;
  if (decision.action === 'hub') {
    return (
      <Suspense fallback={<div className="min-h-screen bg-bg-primary" aria-busy="true" />}>
        <LegalHubPage />
      </Suspense>
    );
  }
  return <>{children}</>;
}
