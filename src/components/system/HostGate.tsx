import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { HostNotice } from '@/components/system/HostNotice';
import { useHostmoveT } from '@/i18n/hostmoveNamespace';
import { APEX_REDIRECT_ON, ENABLED_HOSTS } from '@/lib/appOrigin';
import { countPendingChanges, apexAuthReturnPath, movedAnyway, setApexHold, syncApexHold } from '@/lib/hostHandoff';
import { clientHostDecision, isApexHost } from '@/lib/hosts';
import { peekPostAuthPath, setPostAuthPath } from '@/lib/inviteRedirect';
import { isNative } from '@/lib/native/platform';

const HOLD_CHECK_MS = 15_000;

function Moving() {
  const { t } = useHostmoveT();
  return (
    <div role="status" aria-label={t('loading')} className="flex min-h-screen items-center justify-center bg-bg-primary">
      <span className="h-8 w-8 animate-spin rounded-full border-2 border-accent border-t-transparent motion-reduce:animate-none" />
    </div>
  );
}

/**
 * Client-side half of the host rules in src/lib/hosts.ts (the Worker handles direct page loads). Every environment
 * other than the two Vireek hosts, and every build with the switches off, renders its children untouched.
 */
export function HostGate({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [held, setHeld] = useState(false);
  const { pathname, search, hash } = location;
  const from = (location.state as { from?: unknown } | null)?.from;

  const onApex = !isNative() && ENABLED_HOSTS.has('app') && isApexHost(window.location.hostname);
  const decision = useMemo(
    () =>
      isNative()
        ? ({ action: 'stay' } as const)
        : clientHostDecision({ hostname: window.location.hostname, pathname, search, hash }, ENABLED_HOSTS, APEX_REDIRECT_ON),
    [pathname, search, hash],
  );
  const toApp = decision.action === 'leave' && decision.to === 'app';
  const returnTo = toApp ? apexAuthReturnPath(pathname, from, peekPostAuthPath()) : null;

  useEffect(() => {
    if (returnTo) setPostAuthPath(returnTo);
  }, [returnTo]);

  const target = decision.action === 'leave' ? decision.url : null;
  const internal = decision.action === 'internal' ? decision.to : null;

  useEffect(() => {
    if (internal) navigate(internal, { replace: true });
  }, [internal, navigate]);

  useEffect(() => {
    if (!target || returnTo) return;
    if (!toApp) {
      window.location.replace(target);
      return;
    }
    let cancelled = false;
    void countPendingChanges().then((pending) => {
      if (cancelled) return;
      // Offline, unknown or unsent work: stay. Leaving now could strand it on this origin.
      const unsafe = !movedAnyway() && (pending === null || pending > 0);
      if (unsafe || navigator.onLine === false) {
        if (unsafe) setApexHold(true);
        setHeld(true);
        return;
      }
      setApexHold(false);
      window.location.replace(target);
    });
    return () => {
      cancelled = true;
    };
  }, [target, toApp, returnTo]);

  // Keep the Worker's hold cookie current while the app is open on vireek.com.
  useEffect(() => {
    if (!onApex) return;
    const check = () => {
      void syncApexHold();
    };
    check();
    const timer = window.setInterval(check, HOLD_CHECK_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [onApex]);

  if (internal) return <Moving />;
  if (decision.action === 'leave' && !returnTo && !(toApp && held)) return <Moving />;
  return (
    <>
      {children}
      <HostNotice held={toApp && held} />
    </>
  );
}
