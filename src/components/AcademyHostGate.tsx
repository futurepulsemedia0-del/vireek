// src/components/AcademyHostGate.tsx
// In-app navigation half of academy.vireek.com (the Worker handles direct loads). Pass-through while off.
import { Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { useAuth } from '@/contexts/AuthContext';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { currentAcademyMode } from '@/lib/academyHost';
import { ACADEMY_URL, wantsTracking } from '@/lib/academyRoutes';

const AcademyHubPage = lazy(() => import('@/pages/AcademyHubPage').then((m) => ({ default: m.AcademyHubPage })));

const loading = <RouteFallback variant="app" immediate />;

function Leave({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return loading;
}

function AcademyRoutes() {
  const { pathname, search, hash } = useLocation();
  const tail = `${search}${hash}`;
  const bare = pathname.replace(/(.)\/+$/, '$1');
  // Saved progress and the certificate need the vireek.com session.
  if ((bare === '/' || bare === '/academy') && wantsTracking(search)) return <Leave to={`https://vireek.com/academy${tail}`} />;
  if (bare === '/academy') return <Navigate replace to={{ pathname: '/', search, hash }} />;
  if (bare === '/certificate') return <Leave to={`https://vireek.com/academy/certificate${tail}`} />;

  return (
    <Suspense fallback={loading}>
      <Routes>
        <Route path="/" element={<AcademyHubPage />} />
        <Route path="*" element={<Leave to={`https://vireek.com${pathname}${tail}`} />} />
      </Routes>
    </Suspense>
  );
}

/** On vireek.com a signed-out visitor moves to the academy host; a signed-in learner stays with their session. */
function ApexAcademy({ children }: { children: ReactNode }) {
  const { search, hash } = useLocation();
  const { user, loading: authLoading } = useAuth();
  if (wantsTracking(search)) return <>{children}</>;
  if (authLoading) return loading;
  return user ? <>{children}</> : <Leave to={`${ACADEMY_URL}${search}${hash}`} />;
}

export function AcademyHostGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const mode = currentAcademyMode();
  if (mode === 'on-academy') return <AcademyRoutes />;
  if (mode === 'redirect' && pathname.replace(/\/+$/, '') === '/academy') return <ApexAcademy>{children}</ApexAcademy>;
  return <>{children}</>;
}
