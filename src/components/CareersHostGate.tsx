// src/components/CareersHostGate.tsx
// Client-side half of careers.vireek.com. The Worker handles direct loads; this handles in-app navigation
// and renders the clean URLs on the careers host. A transparent pass-through while the switch is off.
import { Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { currentCareersMode } from '@/lib/careersHost';
import { careersCleanPath, careersUrl } from '@/lib/careersRoutes';

const CareersPage = lazy(() => import('@/pages/CareersPage').then((m) => ({ default: m.CareersPage })));
const CareerPostingPage = lazy(() => import('@/pages/CareerPostingPage').then((m) => ({ default: m.CareerPostingPage })));

const loading = <RouteFallback variant="app" immediate />;

/** Full-page navigation to another origin. `replace` keeps the Back button usable. */
function Leave({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return loading;
}

function CareersRoutes() {
  const { pathname, search, hash } = useLocation();
  const clean = careersCleanPath(pathname);
  if (clean) return <Navigate replace to={{ pathname: clean, search, hash }} />;

  return (
    <Suspense fallback={loading}>
      <Routes>
        <Route path="/" element={<CareersPage />} />
        <Route path="/jobs/:slug" element={<CareerPostingPage />} />
        <Route path="/jobs" element={<Navigate replace to={{ pathname: '/', search, hash }} />} />
        {/* Everything else (pricing, login, privacy ...) belongs to vireek.com, which also owns the 404. */}
        <Route path="*" element={<Leave to={`https://vireek.com${pathname}${search}${hash}`} />} />
      </Routes>
    </Suspense>
  );
}

export function CareersHostGate({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const mode = currentCareersMode();
  if (mode === 'on-careers') return <CareersRoutes />;
  const clean = mode === 'redirect' ? careersCleanPath(pathname) : null;
  return clean ? <Leave to={careersUrl(clean, `${search}${hash}`)} /> : <>{children}</>;
}
