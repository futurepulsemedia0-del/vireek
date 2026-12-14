import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { decideMfaEnforcement, parseMfaEnforcementState, type MfaEnforcementState } from '@/lib/mfaEnforcementLogic';
import { withTimeout } from '@/lib/withTimeout';

const MFA_OK_TTL_MS = 5 * 60 * 1000;
let mfaOkCache: { userId: string; at: number } | null = null;
// Unreadable answer (slow / 504) fails open; remember it briefly so page changes never wait on the slow call again.
const MFA_UNKNOWN_TTL_MS = 60 * 1000;
const MFA_FETCH_TIMEOUT_MS = 4000;
let mfaUnknownCache: { userId: string; at: number } | null = null;

function mfaFresh(userId: string | null): boolean {
  if (userId === null) return false;
  const now = Date.now();
  return (mfaOkCache !== null && mfaOkCache.userId === userId && now - mfaOkCache.at < MFA_OK_TTL_MS)
    || (mfaUnknownCache !== null && mfaUnknownCache.userId === userId && now - mfaUnknownCache.at < MFA_UNKNOWN_TTL_MS);
}

/** Fails OPEN on network errors (the server-side checks, e.g. staff-impersonate AAL2, stay authoritative). */
export function useMfaEnforcement(userId: string | null) {
  const [res, setRes] = useState<{ loading: boolean; state: MfaEnforcementState | null }>(() => {
    return { loading: !mfaFresh(userId), state: null };
  });
  const [nonce, setNonce] = useState(0);

  // Re-read the server state after a factor is verified (enrolment finished), so the user is not stuck on a stale "must enrol".
  useEffect(() => {
    if (!userId) return;
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') { mfaOkCache = null; mfaUnknownCache = null; }
      if (event === 'MFA_CHALLENGE_VERIFIED') {
        mfaOkCache = null;
        mfaUnknownCache = null;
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
    if (nonce === 0 && mfaFresh(userId)) {
      setRes({ loading: false, state: null });
      return;
    }
    // Only the first load blocks the UI; a silent refresh must not unmount a page mid-enrolment.
    setRes((p) => (nonce === 0 ? { ...p, loading: true } : p));
    withTimeout(supabase.rpc('mfa_enforcement_state'), MFA_FETCH_TIMEOUT_MS, { data: null, error: { message: 'timeout' } } as { data: unknown; error: { message: string } | null }).then(
      ({ data, error }) => {
        const next = error ? null : parseMfaEnforcementState(data);
        mfaOkCache = !error && decideMfaEnforcement(next) === 'allow' ? { userId, at: Date.now() } : null;
        mfaUnknownCache = error ? { userId, at: Date.now() } : null;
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
