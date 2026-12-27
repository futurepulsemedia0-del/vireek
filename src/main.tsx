import { StrictMode, Suspense } from 'react';
import { safeLazy as lazy } from '@/lib/safeLazy';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { DataRouterShell } from '@/components/system/DataRouterShell';
import { LegalHostBoundary } from '@/components/legal/LegalHostBoundary';
import { AuthProvider } from '@/contexts/AuthContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { UndoProvider } from '@/contexts/UndoContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { ExperimentProvider } from '@/contexts/ExperimentContext';
import { AccessibilityProvider } from '@/contexts/AccessibilityContext';
import { ConnectivityProvider } from '@/contexts/ConnectivityContext';
import { AccessibilityWidget } from '@/components/AccessibilityWidget';
import { LanguagePersistenceSync } from '@/components/LanguagePersistenceSync';
import { RouteEffects } from '@/components/nav/RouteEffects';
import { SessionGuard } from '@/components/session/SessionGuard';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { WidgetBoundary } from '@/components/system/WidgetBoundary';
import { AnalyticsListener } from '@/components/AnalyticsListener';
import { ConsentManager } from '@/components/consent/ConsentManager';
import { ConnectivityShell } from '@/components/system/ConnectivityShell';
import { AppLockGate } from '@/components/native/AppLockGate';
import { BootDismiss } from '@/components/loading/BootDismiss';
import { initNativeRuntime } from '@/lib/native/lifecycle';
import { RegionalProvider } from '@/contexts/RegionalContext';
import { isNative } from '@/lib/native/platform';
import { onSitesHost } from '@/lib/sitesHost';
import { hideNativeSplash } from '@/lib/native/shell';
import { initInstallPrompt } from '@/lib/pwa/installPrompt';
import { initSentry } from '@/lib/sentry';
import { installChunkRecovery } from '@/lib/chunkRecovery';
import { installBootWatchdog } from '@/lib/bootWatchdog';
import { RootErrorBoundary } from '@/components/system/RootErrorBoundary';
import { installErrorBuffer } from '@/lib/supportAgent/errorBuffer';
import { registerServiceWorker } from '@/lib/pwa/swUpdate';
import { initWebVitals } from '@/lib/perf/webVitals';
import { isPayHost } from '@/lib/payHost';
import { installMotionRuntime } from '@/lib/motionPolicy';
import '@/i18n'; // site-wide react-i18next setup — must load before any component uses useTranslation()
import './index.css';
import './styles/editorial.css';
import './styles/editorial-warm.css';
import './styles/headings.css';
import './styles/type-reference.css';
import './styles/a11y.css';
import './styles/motion.css';
import './styles/color-law.css';
import './styles/reference-type.css';
import './styles/sample-type.css';
import './styles/sample-type-roles.css';
import './styles/print.css';

const SupportAgent = lazy(() => import('@/components/support/SupportAgent').then((m) => ({ default: m.SupportAgent })));
const LiveChatWidget = lazy(() => import('@/components/LiveChatWidget').then((m) => ({ default: m.LiveChatWidget })));
const SitesApp = lazy(() => import('@/sites/SitesApp').then((m) => ({ default: m.SitesApp })));
// The customer-page domain renders its own small app: see src/sites/SitesApp.tsx.
const sitesDocument = onSitesHost();

installBootWatchdog(); // launch safety net: stuck boot loader / blank #root → recovery panel with Reload
installMotionRuntime(); // data-motion روی <html> (OS + Accessibility Center) + توقف انیمیشن‌ها در تب پنهان
initWebVitals();
initSentry();
installChunkRecovery();
installErrorBuffer();
initNativeRuntime();
if (!sitesDocument) initInstallPrompt(); // must run at boot: beforeinstallprompt fires only once, early


// pay.vireek.com is a payment page and nothing else: no service worker, analytics, chat or consent banner
// (it sets nothing that needs consent), so the only third-party code there is Stripe's.
const payHost = isPayHost();

// Register the push-notification service worker eagerly.
if (!isNative() && !payHost) registerServiceWorker();

const root = createRoot(document.getElementById('root')!);
if (sitesDocument)
  root.render(
    <StrictMode>
      <Suspense fallback={null}>
        <SitesApp />
      </Suspense>
    </StrictMode>,
  );
else root.render(
  <StrictMode>
    <RootErrorBoundary>
      <DataRouterShell>
        <RouteEffects />
        <BootDismiss />
        {!payHost && <AnalyticsListener />}
        <ThemeProvider>
          <AccessibilityProvider>
            <ExperimentProvider>
              <CurrencyProvider>
                <ToastProvider>
                  <UndoProvider>
                    <ConnectivityProvider>
                      <AuthProvider>
                        <SessionGuard />
                        <RegionalProvider>
                          <ErrorBoundary>
                            <AppLockGate>
                              <ConnectivityShell>
                                <LegalHostBoundary>
                                  <App />
                                </LegalHostBoundary>
                              </ConnectivityShell>
                            </AppLockGate>
                            <WidgetBoundary>
                              <AccessibilityWidget />
                            </WidgetBoundary>
                            <LanguagePersistenceSync />
                            {!payHost && (
                              <>
                                <WidgetBoundary>
                                  <Suspense fallback={null}>
                                    <LiveChatWidget />
                                  </Suspense>
                                </WidgetBoundary>
                                <WidgetBoundary>
                                  <Suspense fallback={null}>
                                    <SupportAgent />
                                  </Suspense>
                                </WidgetBoundary>
                                <WidgetBoundary>
                                  <ConsentManager />
                                </WidgetBoundary>
                              </>
                            )}
                          </ErrorBoundary>
                        </RegionalProvider>
                      </AuthProvider>
                    </ConnectivityProvider>
                  </UndoProvider>
                </ToastProvider>
              </CurrencyProvider>
            </ExperimentProvider>
          </AccessibilityProvider>
        </ThemeProvider>
      </DataRouterShell>
    </RootErrorBoundary>
  </StrictMode>,
);

hideNativeSplash();
