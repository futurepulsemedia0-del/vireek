// src/components/TrustHostGate.tsx
// Client-side half of trust.vireek.com. The Worker handles direct loads; this handles in-app navigation
// and renders the clean URLs on the trust host. A transparent pass-through while the switch is off.
import { Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { currentTrustMode } from '@/lib/trustHost';
import { movedTo, trustUrl } from '@/lib/trustRoutes';

const PublicTrustCenterPage = lazy(() => import('@/pages/PublicTrustCenterPage').then((m) => ({ default: m.PublicTrustCenterPage })));
const ComplianceStatusPage = lazy(() => import('@/pages/ComplianceStatusPage').then((m) => ({ default: m.ComplianceStatusPage })));
const SecurityPortalPage = lazy(() => import('@/pages/SecurityPortalPage').then((m) => ({ default: m.SecurityPortalPage })));
const SecurityPage = lazy(() => import('@/pages/SecurityPage').then((m) => ({ default: m.SecurityPage })));
const SecurityWhitepaperPage = lazy(() => import('@/pages/SecurityWhitepaperPage').then((m) => ({ default: m.SecurityWhitepaperPage })));

const loading = <RouteFallback variant="app" immediate />;

/** Full-page navigation to another origin. `replace` keeps the Back button usable. */
function Leave({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return loading;
}

function TrustRoutes() {
  const { pathname, search, hash } = useLocation();
  const clean = movedTo(pathname);
  // Old paths that differ from their clean form ("/trust/...") are rewritten in place.
  if (clean && clean !== pathname) return <Navigate replace to={{ pathname: clean, search, hash }} />;

  return (
    <Suspense fallback={loading}>
      <Routes>
        <Route path="/" element={<PublicTrustCenterPage />} />
        <Route path="/compliance" element={<ComplianceStatusPage />} />
        <Route path="/portal" element={<SecurityPortalPage />} />
        <Route path="/security" element={<SecurityPage />} />
        <Route path="/security/whitepaper" element={<SecurityWhitepaperPage />} />
        {/* Everything else (pricing, login, privacy ...) belongs to vireek.com, which also owns the 404. */}
        <Route path="*" element={<Leave to={`https://vireek.com${pathname}${search}${hash}`} />} />
      </Routes>
    </Suspense>
  );
}

export function TrustHostGate({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const mode = currentTrustMode();
  if (mode === 'on-trust') return <TrustRoutes />;
  const clean = mode === 'redirect' ? movedTo(pathname) : null;
  return clean ? <Leave to={trustUrl(clean, `${search}${hash}`)} /> : <>{children}</>;
}
