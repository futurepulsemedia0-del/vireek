// src/components/PartnersHostGate.tsx
// Client-side half of partners.vireek.com. A transparent pass-through while the switch is off.
import { Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { PARTNERS_ENABLED_HOSTS } from '@/lib/partnersHost';
import { partnersClientTarget } from '@/lib/partnersRoutes';

const PartnersPage = lazy(() => import('@/pages/PartnersPage').then((m) => ({ default: m.PartnersPage })));

const loading = <RouteFallback variant="app" immediate />;

/** Full-page navigation to another origin. `replace` keeps the Back button usable. */
function Leave({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return loading;
}

export function PartnersHostGate({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const target = partnersClientTarget(window.location.hostname, pathname, `${search}${hash}`, PARTNERS_ENABLED_HOSTS);

  if (target.kind === 'leave') return <Leave to={target.to} />;
  if (target.kind === 'navigate') return <Navigate replace to={target.to} />;
  if (target.kind === 'home-page') {
    return (
      <Suspense fallback={loading}>
        <PartnersPage />
      </Suspense>
    );
  }
  return <>{children}</>;
}
