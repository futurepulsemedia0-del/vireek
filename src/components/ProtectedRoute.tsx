import { ReactNode, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { RouteFallback } from '@/components/loading/RouteFallback';
import { useLoginAlert } from '@/hooks/useLoginAlert';
import { useMfaAccess } from '@/hooks/useMfaAccess';
import { useLegalAcceptance } from '@/hooks/useLegalAcceptance';
import { MfaGraceBanner } from '@/components/security/MfaGraceBanner';
import { MfaBreakGlassBanner } from '@/components/security/MfaBreakGlassBanner';
import { LegalGraceBanner } from '@/components/security/LegalGraceBanner';
import { graceDeadline } from '@/lib/legalAcceptance';
import { SECURITY_SETTINGS_PATH } from '@/lib/mfaChallenge';
import { trackActivity, getIdleMinutes, getSessionAgeHours, clearSessionStart } from '@/lib/enterpriseSecurity';

/** Enforces the account's session policy (idle timeout / max session
 * length) and, when enabled, the IP allowlist — checked once per mount
 * and on a light interval, entirely client-side (see check-ip-policy
 * edge function for the server-side half of the IP check). */
function useSessionPolicyEnforcement(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    trackActivity();

    const activityEvents = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    activityEvents.forEach((ev) => window.addEventListener(ev, trackActivity, { passive: true }));

    const interval = setInterval(async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        if (!accessToken) return;

        const { data: policy } = await supabase.from('security_policies').select('*').maybeSingle();
        if (!policy) return;

        if (policy.session_idle_minutes > 0 && getIdleMinutes() > policy.session_idle_minutes) {
          clearSessionStart();
          await supabase.auth.signOut();
          window.location.href = '/login?reason=idle_timeout';
          return;
        }

        if (policy.session_max_hours > 0 && getSessionAgeHours() > policy.session_max_hours) {
          clearSessionStart();
          await supabase.auth.signOut();
          window.location.href = '/login?reason=session_expired';
          return;
        }
        if (policy.ip_restriction_enabled) {
          const { data, error } = await supabase.functions.invoke('check-ip-policy', {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (!error && data && data.enforced && data.allowed === false) {
            await supabase.auth.signOut();
            window.location.href = '/login';
          }
        }
      } catch {
        // Fail open — never lock a legitimate user out due to a network blip.
      }
    }, 60_000);

    return () => {
      activityEvents.forEach((ev) => window.removeEventListener(ev, trackActivity));
      clearInterval(interval);
    };
  }, [enabled]);
}

/** true = signed in at AAL1 but the account has a verified authenticator, so /mfa must run first. null = still checking. */
function useMfaPending(userId: string | null): boolean | null {
  const [pending, setPending] = useState<boolean | null>(null);
  useEffect(() => {
    if (!userId) {
      setPending(null);
      return;
    }
    let cancelled = false;
    supabase.auth.mfa
      .getAuthenticatorAssuranceLevel()
      .then(({ data }) => {
        if (!cancelled) setPending(!!data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2');
      })
      .catch(() => {
        if (!cancelled) setPending(false); // fail open on a network blip, like the policy checks above
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);
  return pending;
}

// Every dashboard route mounts its own ProtectedRoute. The full-screen loader is only for the FIRST gate pass of a
// signed-in user; after that, page changes render immediately and the gates refresh silently (a redirect still
// happens if a gate later says so).
let gatePassedFor: string | null = null;

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const location = useLocation();

  useSessionPolicyEnforcement(Boolean(session));
  const mfa = useMfaAccess(session?.user?.id ?? null);
  const legal = useLegalAcceptance(session?.user?.id ?? null, location.pathname);
  useLoginAlert(Boolean(session));

  const userId = session?.user?.id ?? null;
  const gatesBusy = mfa.loading || legal.loading;
  useEffect(() => {
    if (!userId) gatePassedFor = null;
    else if (!gatesBusy) gatePassedFor = userId;
  }, [userId, gatesBusy]);
  const gatesAlreadyPassed = userId !== null && gatePassedFor === userId;

  if (loading) {
    return <RouteFallback variant="data" fullScreen />;
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  if (gatesBusy && !gatesAlreadyPassed) {
    return <RouteFallback variant="data" fullScreen />;
  }

  if (mfa.decision === 'must_step_up') {
    return <Navigate to="/mfa" state={{ from: location.pathname + location.search }} replace />;
  }
  if (mfa.decision === 'must_enroll' && !location.pathname.startsWith(SECURITY_SETTINGS_PATH)) {
    return <Navigate to={`${SECURITY_SETTINGS_PATH}?mfa=required`} replace />;
  }
  if (legal.decision === 'must_accept') {
    // after MFA, before any product page: a material legal change must be accepted first
    return <Navigate to="/legal/accept" state={{ from: location.pathname + location.search }} replace />;
  }
  return (
    <>
      {mfa.decision === 'grace' && <MfaGraceBanner daysLeft={mfa.state?.days_left ?? null} />}
      {mfa.decision === 'break_glass' && <MfaBreakGlassBanner expiresAt={mfa.state?.break_glass_expires_at ?? null} />}
      {legal.decision !== 'must_accept' && !location.pathname.startsWith('/legal/accept') && <LegalGraceBanner deadline={graceDeadline(legal.state)} />}
      {children}
    </>
  );
}
