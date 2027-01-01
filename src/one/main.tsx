// Entry point of VIREEK ONE (one.vireek.com). Same providers as src/main.tsx, without marketing widgets,
// analytics, consent banner or service worker. Support chat is mounted in ConsoleShell (signed-in staff only).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DataRouterShell } from '@/components/system/DataRouterShell';
import { RootErrorBoundary } from '@/components/system/RootErrorBoundary';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { WidgetBoundary } from '@/components/system/WidgetBoundary';
import { AccessibilityWidget } from '@/components/AccessibilityWidget';
import { LanguagePersistenceSync } from '@/components/LanguagePersistenceSync';
import { SessionGuard } from '@/components/session/SessionGuard';
import { AuthProvider } from '@/contexts/AuthContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { UndoProvider } from '@/contexts/UndoContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { ExperimentProvider } from '@/contexts/ExperimentContext';
import { AccessibilityProvider } from '@/contexts/AccessibilityContext';
import { ConnectivityProvider } from '@/contexts/ConnectivityContext';
import { RegionalProvider } from '@/contexts/RegionalContext';
import { AriaLiveRegion } from '@/lib/a11y/announcer';
import { initSentry } from '@/lib/sentry';
import { installChunkRecovery } from '@/lib/chunkRecovery';
import { installErrorBuffer } from '@/lib/supportAgent/errorBuffer';
import { installMotionRuntime } from '@/lib/motionPolicy';
import '@/i18n';
import './strings';
import '@/i18n'; // site-wide react-i18next setup — must load before any component uses useTranslation()
import '@/index.css';
import '@/styles/editorial.css';
import '@/styles/editorial-warm.css';
import '@/styles/headings.css';
import '@/styles/type-reference.css';
import '@/styles/a11y.css';
import '@/styles/motion.css';
import '@/styles/color-law.css';
import '@/styles/reference-type.css';
import '@/styles/sample-type.css';
import '@/styles/sample-type-roles.css';
import '@/styles/print.css';
import { ConsoleRoutes } from './ConsoleRoutes';

installMotionRuntime();
initSentry();
installChunkRecovery();
installErrorBuffer();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <DataRouterShell>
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
                            <AriaLiveRegion />
                            <ConsoleRoutes />
                            <WidgetBoundary>
                              <AccessibilityWidget />
                            </WidgetBoundary>
                            <LanguagePersistenceSync />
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
