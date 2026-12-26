import { Suspense, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { currentPayMode } from '@/lib/payHost';
import { PAY_ORIGIN_URL, cleanPayPath, isPayLegalPath, isPayToken } from '@/lib/payRoutes';

const PublicPaymentPage = lazy(() => import('@/pages/PublicPaymentPage').then((m) => ({ default: m.PublicPaymentPage })));
const SplitPayerPayPage = lazy(() => import('@/pages/SplitPayerPayPage').then((m) => ({ default: m.SplitPayerPayPage })));
const PaymentResultPage = lazy(() => import('@/pages/PaymentResultPage').then((m) => ({ default: m.PaymentResultPage })));
const PayHomePage = lazy(() => import('@/pages/pay/PayHomePage'));
const PayNotFoundPage = lazy(() => import('@/pages/pay/PayNotFoundPage'));

/** Full-document navigation: the destination is another origin. */
function Leave({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);
  return <RouteFallback variant="app" immediate />;
}

function ShareRoute() {
  const { token } = useParams();
  return isPayToken(token) ? <SplitPayerPayPage /> : <PayNotFoundPage />;
}

function TokenRoute() {
  const { token } = useParams();
  return isPayToken(token) ? <PublicPaymentPage /> : <PayNotFoundPage />;
}

function PayRoutes() {
  const { pathname, search, hash } = useLocation();
  const moved = cleanPayPath(pathname);
  if (moved) return <Navigate to={{ pathname: moved, search, hash }} replace />;
  if (isPayLegalPath(pathname)) return <Leave to={`https://vireek.com${pathname}${search}${hash}`} />;
  return (
    <Suspense fallback={<RouteFallback variant="app" immediate />}>
      <Routes>
        <Route path="/" element={<PayHomePage />} />
        <Route path="/result" element={<PaymentResultPage />} />
        <Route path="/share/:token" element={<ShareRoute />} />
        <Route path="/:token" element={<TokenRoute />} />
        <Route path="*" element={<PayNotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

/**
 * On pay.vireek.com only the payment pages exist. Elsewhere, once the host is enabled, in-app navigation to an
 * old payment address moves to the pay host (direct loads are already redirected by the Worker).
 */
export function PayHostGate({ children }: { children: ReactNode }) {
  const { pathname, search, hash } = useLocation();
  const mode = currentPayMode();
  if (mode === 'on-pay') return <PayRoutes />;
  if (mode === 'redirect') {
    const moved = cleanPayPath(pathname);
    if (moved) return <Leave to={`${PAY_ORIGIN_URL}${moved}${search}${hash}`} />;
  }
  return <>{children}</>;
}
