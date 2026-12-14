import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { decideMfaEnforcement, parseMfaEnforcementState, type MfaEnforcementState } from '@/lib/mfaEnforcementLogic';

const MFA_OK_TTL_MS = 5 * 60 * 1000;
let mfaOkCache: { userId: string; at: number } | null = null;

/** Fails OPEN on network errors (the server-side checks, e.g. staff-impersonate AAL2, stay authoritative). */
export function useMfaEnforcement(userId: string | null) {
  const [res, setRes] = useState<{ loading: boolean; state: MfaEnforcementState | null }>(() => {
    const hit = userId !== null && mfaOkCache !== null && mfaOkCache.userId === userId && Date.now() - mfaOkCache.at < MFA_OK_TTL_MS;
    return { loading: !hit, state: null };
  });
  const [nonce, setNonce] = useState(0);

  // Re-read the server state after a factor is verified (enrolment finished), so the user is not stuck on a stale "must enrol".
  useEffect(() => {
    if (!userId) return;
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') mfaOkCache = null;
      if (event === 'MFA_CHALLENGE_VERIFIED') {
        mfaOkCache = null;
        setNonce((n) => n + 1);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setRes({ loading: false, state: null });
      return;
    }
    let cancelled = false;
    if (nonce === 0 && mfaOkCache !== null && mfaOkCache.userId === userId && Date.now() - mfaOkCache.at < MFA_OK_TTL_MS) {
      setRes({ loading: false, state: null });
      return;
    }
    // Only the first load blocks the UI; a silent refresh must not unmount a page mid-enrolment.
    setRes((p) => (nonce === 0 ? { ...p, loading: true } : p));
    supabase.rpc('mfa_enforcement_state').then(
      ({ data, error }) => {
        const next = error ? null : parseMfaEnforcementState(data);
        mfaOkCache = !error && decideMfaEnforcement(next) === 'allow' ? { userId, at: Date.now() } : null;
        if (!cancelled) setRes({ loading: false, state: next });
      },
      () => {
        if (!cancelled) setRes({ loading: false, state: null });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return { loading: res.loading, state: res.state, decision: decideMfaEnforcement(res.state) };
}
