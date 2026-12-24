// src/components/SandboxHostGate.tsx
// Client-side half of sandbox.vireek.com. A transparent pass-through while the switch is off.
import { Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { parseEnabledHosts } from '@/lib/hosts';
import { sandboxClientTarget } from '@/lib/sandboxRoutes';

const SandboxPage = lazy(() => import('@/pages/SandboxPage').then((m) => ({ default: m.SandboxPage })));
const ENABLED = parseEnabledHosts(import.meta.env.VITE_ENABLED_HOSTS as string | undefined);
const loading = <RouteFallback variant="app" immediate />;

/** Full-page navigation to another origin. `replace` keeps the Back button usable. */
function Leave({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return loading;
}

export function SandboxHostGate({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const target = sandboxClientTarget(window.location.hostname, pathname, `${search}${hash}`, ENABLED);

  if (target.kind === 'leave') return <Leave to={target.to} />;
  if (target.kind === 'navigate') return <Navigate replace to={target.to} />;
  if (target.kind === 'page') {
    return (
      <Suspense fallback={loading}>
        <SandboxPage />
      </Suspense>
    );
  }
  return <>{children}</>;
}
