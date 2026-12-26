import * as Sentry from '@sentry/react';
import { isNative } from '@/lib/native/platform';
import { scrubBreadcrumb, scrubSentryEvent } from '@/lib/sentryScrub';
import { isPortalSurface } from '@/lib/portalHost';

const DSN = import.meta.env.VITE_SENTRY_DSN;

/** Call once, as early as possible (before the app renders). */
export function initSentry() {
  if (!DSN) return; // no DSN set (e.g. local dev) — skip silently, no crash

  if (isNative()) {
    // Native build: also captures Swift/Kotlin crashes. Same project, same user/context helpers below.
    void import('@/lib/native/sentryNative').then((m) => m.initNativeSentry(DSN));
    return;
  }
  
  Sentry.init({
    dsn: DSN,
    environment: import.meta.env.MODE,
    tracesSampleRate: import.meta.env.MODE === 'production' ? 0.2 : 0,
    integrations: [Sentry.browserTracingIntegration()],
    ignoreErrors: [
      // Noise that isn't an actionable bug — keeps the dashboard signal-only.
      'ResizeObserver loop limit exceeded',
      'Non-Error promise rejection captured',
    ],
    // Strip anything that could carry PII before it leaves the browser.
    sendDefaultPii: false,
    beforeBreadcrumb: (b) => scrubBreadcrumb(b),
    beforeSend: (event) => scrubSentryEvent(event),
    beforeSendTransaction: (event) => scrubSentryEvent(event),
    // Performance traces carry URLs in their spans; none are sent from token pages.
    beforeSendTransaction: (event) => (isPortalSurface(window.location.pathname) ? null : scrubSentryEvent(event)),
  });
}

/** Call after login/logout so errors can be traced to an account — id only, no PII. */
export function setSentryUser(user: { id: string } | null) {
  Sentry.setUser(user ? { id: user.id } : null);
}

/** Manual capture — use in catch blocks for handled errors worth tracking. */
export function captureError(error: unknown, context?: Record<string, unknown>) {
    if (isNative()) void import('@/lib/native/reviewService').then((m) => m.recordError()).catch(() => undefined);
   if (isNative()) void import('@/lib/native/reviewService').then((m) => m.recordError()).catch(() => undefined);
  Sentry.captureException(error, context ? { extra: context } : undefined);
}
