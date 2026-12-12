import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useMfaEnforcement } from '@/hooks/useMfaEnforcement';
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

/** true = AAL1 session with a verified authenticator (step-up needed). null = still checking. Fails open on a network blip. */
function useStepUpPending(userId: string | null): boolean | null {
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
        if (!cancelled) setPending(false); // the server-side checks stay authoritative
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);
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
