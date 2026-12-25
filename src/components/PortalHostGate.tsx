// src/components/PortalHostGate.tsx
// Client-side half of portal.vireek.com. The Worker handles direct loads; this handles in-app navigation
// and /track links. A transparent pass-through while the switch is off.
import { Suspense, useEffect, type ReactNode } from 'react';
import { Route, Routes, useLocation, useParams } from 'react-router-dom';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { PortalBrandShell } from '@/components/portal/PortalBrandShell';
import { NetworkStatusStrip } from '@/components/system/NetworkStatusStrip';
import { UpdatePrompt } from '@/components/system/UpdatePrompt';
import { readRememberedJob } from '@/lib/homeowner/homeownerPwa';
import { currentPortalMode } from '@/lib/portalHost';
import { portalClientTarget } from '@/lib/portalRoutes';
import { safeLazy as lazy } from '@/lib/safeLazy';

const Home = lazy(() => import('@/pages/PortalHomePage').then((m) => ({ default: m.PortalHomePage })));
const Portal = lazy(() => import('@/pages/CustomerPortalPage').then((m) => ({ default: m.CustomerPortalPage })));
const History = lazy(() => import('@/pages/CustomerPortalHistoryPage').then((m) => ({ default: m.CustomerPortalHistoryPage })));
const Inventory = lazy(() => import('@/pages/CustomerPortalInventoryPage').then((m) => ({ default: m.CustomerPortalInventoryPage })));
const Tracking = lazy(() => import('@/pages/TrackingPage').then((m) => ({ default: m.TrackingPage })));
const Quote = lazy(() => import('@/pages/QuoteAcceptPage').then((m) => ({ default: m.QuoteAcceptPage })));
const Sign = lazy(() => import('@/pages/SignDocumentPage').then((m) => ({ default: m.SignDocumentPage })));
const Invoice = lazy(() => import('@/pages/InvoicePage').then((m) => ({ default: m.InvoicePage })));
const Review = lazy(() => import('@/pages/ReviewSubmitPage').then((m) => ({ default: m.ReviewSubmitPage })));
const Reschedule = lazy(() => import('@/pages/ReschedulePage').then((m) => ({ default: m.ReschedulePage })));
const Summary = lazy(() => import('@/pages/JobSummaryPublicPage').then((m) => ({ default: m.JobSummaryPublicPage })));
const Emergency = lazy(() => import('@/pages/EmergencyTriagePage').then((m) => ({ default: m.EmergencyTriagePage })));

const loading = <RouteFallback variant="app" immediate />;
const TOKEN_PREFIXES = ['portal', 'track', 'quote', 'sign', 'invoice', 'review', 'reschedule', 'summary', 'emergency'];

/** Full-page navigation to another origin. `replace` keeps the Back button usable. */
function Leave({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return loading;
}

/** History and inventory use the marketing header on other hosts; here they get the business's own brand. */
function Branded({ children }: { children: ReactNode }) {
  const { token } = useParams<{ token: string }>();
  return (
    <PortalBrandShell token={token}>
      <div className="flex flex-1 flex-col [&>*]:!min-h-0 [&>*]:flex-1">{children}</div>
    </PortalBrandShell>
  );
}

function PortalRoutes() {
  const { pathname, search, hash } = useLocation();
  return (
    <>
      <Suspense fallback={loading}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/track" element={<Home variant="track" />} />
          <Route path="/track/:token" element={<Tracking />} />
          <Route path="/portal/:token" element={<Portal />} />
          <Route path="/portal/:token/history" element={<Branded><History /></Branded>} />
          <Route path="/portal/:token/inventory" element={<Branded><Inventory /></Branded>} />
          <Route path="/quote/:token" element={<Quote />} />
          <Route path="/sign/:token" element={<Sign />} />
          <Route path="/invoice/:token" element={<Invoice />} />
          <Route path="/review/:token" element={<Review />} />
          <Route path="/reschedule/:token" element={<Reschedule />} />
          <Route path="/summary/:token" element={<Summary />} />
          <Route path="/emergency/:token" element={<Emergency />} />
          {/* A damaged token link stays here: redirecting it would send the token to another host. */}
          {TOKEN_PREFIXES.map((p) => (
            <Route key={p} path={`/${p}/*`} element={<Home variant="invalid" />} />
          ))}
          <Route path="*" element={<Leave to={`https://vireek.com${pathname}${search}${hash}`} />} />
        </Routes>
      </Suspense>
      <UpdatePrompt />
      <NetworkStatusStrip />
    </>
  );
}

const isStandalone = (): boolean =>
  window.matchMedia?.('(display-mode: standalone)').matches === true ||
  (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

export function PortalHostGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const mode = currentPortalMode();
  if (mode === 'on-portal') return <PortalRoutes />;
  const to =
    mode === 'redirect'
      ? portalClientTarget(location, { standalone: isStandalone(), rememberedJob: readRememberedJob() })
      : null;
  return to ? <Leave to={to} /> : <>{children}</>;
}
