// src/components/MarketplaceHostGate.tsx
// In-app navigation half of marketplace.vireek.com (the Worker handles direct loads). Pass-through while off.
import { Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { currentMarketplaceMode } from '@/lib/marketplaceHost';
import { MARKETPLACE_URL } from '@/lib/marketplaceRoutes';

const MarketplacePage = lazy(() => import('@/pages/MarketplacePage').then((m) => ({ default: m.MarketplacePage })));

const loading = <RouteFallback variant="app" immediate />;

function Leave({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return loading;
}

function MarketplaceRoutes() {
  const { pathname, search, hash } = useLocation();
  if (pathname.replace(/\/+$/, '') === '/marketplace') return <Navigate replace to={{ pathname: '/', search, hash }} />;
  return (
    <Suspense fallback={loading}>
      <Routes>
        <Route path="/" element={<MarketplacePage />} />
        <Route path="*" element={<Leave to={`https://vireek.com${pathname}${search}${hash}`} />} />
      </Routes>
    </Suspense>
  );
}

export function MarketplaceHostGate({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const mode = currentMarketplaceMode();
  if (mode === 'on-marketplace') return <MarketplaceRoutes />;
  if (mode === 'redirect' && pathname.replace(/\/+$/, '') === '/marketplace') {
    return <Leave to={`${MARKETPLACE_URL}${search}${hash}`} />;
  }
  return <>{children}</>;
}
