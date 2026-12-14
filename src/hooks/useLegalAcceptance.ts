import { useCallback, useEffect, useState } from 'react';
import { decideLegalGate, type LegalAcceptanceState, type LegalGateDecision } from '@/lib/legalAcceptance';
import { fetchLegalAcceptanceState } from '@/lib/legalAcceptanceApi';
import { withTimeout } from '@/lib/withTimeout';

// Every protected route mounts its own ProtectedRoute, so without a cache each navigation would re-run the RPC and
// flash a spinner. Only a clean "ok" is cached, and only for a few minutes: a pending acceptance is always re-checked.
const OK_TTL_MS = 5 * 60 * 1000;
let okCache: { userId: string; at: number } | null = null;
// An unreadable answer (RPC slow / 504 / not deployed) fails OPEN. Remember that for a short while too, otherwise every
// page change re-runs the slow call behind a full-screen loader.
const UNKNOWN_TTL_MS = 60 * 1000;
const FETCH_TIMEOUT_MS = 2000;
let unknownCache: { userId: string; at: number } | null = null;

function isFresh(userId: string | null): boolean {
  if (userId === null) return false;
  const now = Date.now();
  return (okCache !== null && okCache.userId === userId && now - okCache.at < OK_TTL_MS)
    || (unknownCache !== null && unknownCache.userId === userId && now - unknownCache.at < UNKNOWN_TTL_MS);
}

export function clearLegalAcceptanceCache(): void {
  okCache = null;
  unknownCache = null;
}

/**
 * Fails OPEN when the state cannot be read (network blip, RPC not deployed yet): the gate is a routing convenience,
 * the acceptance record itself is written server-side. Same trade-off as useMfaEnforcement.
 */
export function useLegalAcceptance(userId: string | null, pathname: string) {
  const cached = isFresh(userId);
  const [res, setRes] = useState<{ loading: boolean; state: LegalAcceptanceState | null }>({ loading: !cached, state: null });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!userId) {
      setRes({ loading: false, state: null });
      return;
    }
    if (nonce === 0 && isFresh(userId)) {
      setRes({ loading: false, state: null });
      return;
    }
    let cancelled = false;
    setRes((p) => ({ ...p, loading: true }));
    withTimeout(fetchLegalAcceptanceState(), FETCH_TIMEOUT_MS, null).then(
      (state) => {
        if (state && state.decision === 'ok' && state.required.length === 0) okCache = { userId, at: Date.now() };
        else okCache = null;
        unknownCache = state === null ? { userId, at: Date.now() } : null;
        if (!cancelled) setRes({ loading: false, state });
      },
      () => { if (!cancelled) setRes({ loading: false, state: null }); },
    );
    return () => { cancelled = true; };
  }, [userId, nonce]);

  const refresh = useCallback(() => { clearLegalAcceptanceCache(); setNonce((n) => n + 1); }, []);
  const decision: LegalGateDecision = decideLegalGate(res.state, pathname);
  return { loading: res.loading, state: res.state, decision, refresh };
}
