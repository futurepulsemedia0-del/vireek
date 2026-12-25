// The whole application of the customer-page domain: two public pages and nothing else.
// No sign-in screens, support agent, live chat, Google Analytics, service worker or install prompt.
import { Suspense, useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { AccessibilityWidget } from '@/components/AccessibilityWidget';
import { ConsentManager } from '@/components/consent/ConsentManager';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { BootDismiss } from '@/components/loading/BootDismiss';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { DataRouterShell } from '@/components/system/DataRouterShell';
import { RootErrorBoundary } from '@/components/system/RootErrorBoundary';
import { WidgetBoundary } from '@/components/system/WidgetBoundary';
import { AccessibilityProvider } from '@/contexts/AccessibilityContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { AriaLiveRegion } from '@/lib/a11y/announcer';
import { safeLazy as lazy } from '@/lib/safeLazy';

const PublicLandingPage = lazy(() =>
  import('@/pages/PublicLandingPage').then((m) => ({ default: m.PublicLandingPage })),
);
const BookingPage = lazy(() => import('@/pages/BookingPage').then((m) => ({ default: m.BookingPage })));

const loading = <RouteFallback variant="app" immediate />;

/** Anything else (cookie policy, terms ...) belongs to vireek.com. The fragment is not forwarded. */
function LeaveToProduct() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    window.location.replace(`https://vireek.com${pathname}${search}`);
  }, [pathname, search]);
  return loading;
}

export function SitesApp() {
  return (
    <RootErrorBoundary>
      <DataRouterShell>
        <BootDismiss />
        <ThemeProvider>
          <AccessibilityProvider>
            <ToastProvider>
              {/* ConsentManager reads the auth context. No session can exist here: see src/lib/supabase.ts. */}
              <AuthProvider>
                <ErrorBoundary>
                  <AriaLiveRegion />
                  <Suspense fallback={loading}>
                    <Routes>
                      <Route path="/lp/:slug" element={<PublicLandingPage />} />
                      <Route path="/book/:slug" element={<BookingPage />} />
                      <Route path="*" element={<LeaveToProduct />} />
                    </Routes>
                  </Suspense>
                  <WidgetBoundary>
                    <AccessibilityWidget />
                  </WidgetBoundary>
                  <WidgetBoundary>
                    <ConsentManager />
                  </WidgetBoundary>
                </ErrorBoundary>
              </AuthProvider>
            </ToastProvider>
          </AccessibilityProvider>
        </ThemeProvider>
      </DataRouterShell>
    </RootErrorBoundary>
  );
}
