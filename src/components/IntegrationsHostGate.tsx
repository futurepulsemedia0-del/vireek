// src/components/IntegrationsHostGate.tsx
// Client-side half of integrations.vireek.com. A transparent pass-through while the switch is off.
import { Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { currentIntegrationsMode } from '@/lib/integrationHost';
import { INTEGRATION_SLUGS, integrationMovedTo, integrationUrl } from '@/lib/integrationRoutes';

const IntegrationsHubPage = lazy(() => import('@/pages/IntegrationsHubPage').then((m) => ({ default: m.IntegrationsHubPage })));
const IntegrationDetailPage = lazy(() => import('@/pages/IntegrationDetailPage').then((m) => ({ default: m.IntegrationDetailPage })));
const MarketplacePage = lazy(() => import('@/pages/MarketplacePage').then((m) => ({ default: m.MarketplacePage })));

const loading = <RouteFallback variant="app" immediate />;

function Leave({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return loading;
}

/** "/:slug" must not swallow /pricing, /login ...: only real integrations render here. */
function SlugRoute() {
  const { slug } = useParams<{ slug: string }>();
  const { pathname, search, hash } = useLocation();
  return slug && INTEGRATION_SLUGS.includes(slug) ? (
    <IntegrationDetailPage />
  ) : (
    <Leave to={`https://vireek.com${pathname}${search}${hash}`} />
  );
}

function CatalogRoutes() {
  const { pathname, search, hash } = useLocation();
  const clean = integrationMovedTo(pathname);
  if (clean && clean !== pathname) return <Navigate replace to={{ pathname: clean, search, hash }} />;

  return (
    <Suspense fallback={loading}>
      <Routes>
        <Route path="/" element={<IntegrationsHubPage />} />
        <Route path="/marketplace" element={<MarketplacePage />} />
        <Route path="/:slug" element={<SlugRoute />} />
        <Route path="*" element={<Leave to={`https://vireek.com${pathname}${search}${hash}`} />} />
      </Routes>
    </Suspense>
  );
}

export function IntegrationsHostGate({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const mode = currentIntegrationsMode();
  if (mode === 'on-host') return <CatalogRoutes />;
  const clean = mode === 'redirect' ? integrationMovedTo(pathname) : null;
  return clean ? <Leave to={integrationUrl(clean, `${search}${hash}`)} /> : <>{children}</>;
}
