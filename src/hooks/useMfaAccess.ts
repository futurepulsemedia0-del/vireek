import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useMfaEnforcement } from '@/hooks/useMfaEnforcement';
import { withTimeout } from '@/lib/withTimeout';
import type { MfaEnforcementDecision, MfaEnforcementState } from '@/lib/mfaEnforcementLogic';

/**
 * allow / grace / must_enroll come from the enrolment policy (mfa_enforcement_state).
 * must_step_up = signed in at AAL1 but the account has a verified authenticator, so /mfa must run first.
 * break_glass  = staff only: an audited, unexpired break-glass grant exempts the enrolment block (shown as a banner).
 */
export type MfaAccessDecision = MfaEnforcementDecision | 'must_step_up' | 'break_glass';

export interface MfaAccess {
  loading: boolean;
  state: MfaEnforcementState | null;
  decision: MfaAccessDecision;
}

const STEP_UP_OK_TTL_MS = 5 * 60 * 1000;
let stepUpOkCache: { userId: string; at: number } | null = null;

/** true = AAL1 session with a verified authenticator (step-up needed). null = still checking. Fails open on a network blip. */
function useStepUpPending(userId: string | null): boolean | null {
  const [pending, setPending] = useState<boolean | null>(() =>
    userId !== null && stepUpOkCache !== null && stepUpOkCache.userId === userId && Date.now() - stepUpOkCache.at < STEP_UP_OK_TTL_MS ? false : null,
  );
  useEffect(() => {
    if (!userId) {
      setPending(null);
      return;
    }
    if (stepUpOkCache !== null && stepUpOkCache.userId === userId && Date.now() - stepUpOkCache.at < STEP_UP_OK_TTL_MS) {
      setPending(false);
      return;
    }
    let cancelled = false;
    // 4 s cap: a slow auth server must not hold a full-screen loader on every page change. On timeout we fail open
    // for 60 s only (the server-side AAL2 checks stay authoritative).
    const TIMEOUT = Symbol('timeout');
    withTimeout<Awaited<ReturnType<typeof supabase.auth.mfa.getAuthenticatorAssuranceLevel>> | typeof TIMEOUT>(
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(), 2000, TIMEOUT,
    )
      .then((res) => {
        if (res === TIMEOUT) {
          stepUpOkCache = { userId, at: Date.now() - (STEP_UP_OK_TTL_MS - 60_000) };
          if (!cancelled) setPending(false);
          return;
        }
        const { data } = res;
        const needs = !!data && data.nextLevel === 'aal2' && data.currentLevel !== 'aal2';
        stepUpOkCache = needs ? null : { userId, at: Date.now() };
        if (!cancelled) setPending(needs);
      })
      .catch(() => {
        if (!cancelled) setPending(false); // the server-side checks stay authoritative
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') stepUpOkCache = null;
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return pending;
}

/** One answer to "may this signed-in user see this page?" for ProtectedRoute and StaffRoute. */
export function useMfaAccess(userId: string | null): MfaAccess {
  const enforcement = useMfaEnforcement(userId);
  const stepUp = useStepUpPending(userId);

  if (!userId) return { loading: false, state: null, decision: 'allow' };

  const loading = enforcement.loading || stepUp === null;
  let decision: MfaAccessDecision = enforcement.decision;

  if (stepUp === true) {
    decision = 'must_step_up';
  } else if (decision === 'must_enroll' && enforcement.state?.break_glass_active) {
    decision = 'break_glass';
  }

  return { loading, state: enforcement.state, decision };
}
