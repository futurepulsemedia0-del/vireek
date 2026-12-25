// Client-side half of the support.vireek.com split (the Worker handles document loads, this handles
// navigation inside the SPA). Transparent while "support" is not in VITE_ENABLED_HOSTS.
import { Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { clientHostAction, type OptionalHostId } from '@/lib/hosts';
import { ENABLED_HOSTS } from '@/lib/helpUrl';
import { isNative } from '@/lib/native/platform';

const SupportHostRoutes = lazy(() => import('./SupportHostRoutes').then((m) => ({ default: m.SupportHostRoutes })));

const replaceLocation = (url: string) => window.location.replace(url);
const fallback = <RouteFallback variant="app" immediate />;

export interface SupportHostGateProps {
  children: ReactNode;
  hostname?: string;
  enabled?: ReadonlySet<OptionalHostId>;
  go?: (url: string) => void;
}

export function SupportHostGate({
  children,
  hostname = window.location.hostname,
  enabled = ENABLED_HOSTS,
  go = replaceLocation,
}: SupportHostGateProps) {
  const { pathname, search, hash, key } = useLocation();
  const action = isNative()
    ? ({ kind: 'pass' } as const)
    : clientHostAction({ hostname, pathname, search, hash, initial: key === 'default', enabled });
  const leaveTo = action.kind === 'leave' ? action.url : null;

  useEffect(() => {
    if (leaveTo) go(leaveTo);
  }, [leaveTo, go]);

  if (action.kind === 'pass') return <>{children}</>;
  if (action.kind === 'leave') return fallback;
  if (action.kind === 'rewrite') return <Navigate to={action.to} replace />;
  return (
    <Suspense fallback={fallback}>
      <SupportHostRoutes go={go} />
    </Suspense>
  );
}
