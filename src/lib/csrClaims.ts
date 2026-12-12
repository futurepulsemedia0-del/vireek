// CSR desk: who is working a call. Pure; the server (csr_claim_call / csr-call-transfer) is the authority.

export const CLAIM_HEARTBEAT_MS = 45_000; // claim TTL is 120 s server-side

/** free = nobody, mine = this user, other = a colleague, unknown = claim service unreachable (never blocks the CSR). */
export type ClaimState = 'free' | 'mine' | 'other' | 'unknown';

export interface ClaimResult {
  ok: boolean;
  claimed_by: string | null;
  expires_at: string | null;
}

export function parseClaimResult(raw: unknown): ClaimResult {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    ok: o.ok === true,
    claimed_by: typeof o.claimed_by === 'string' ? o.claimed_by : null,
    expires_at: typeof o.expires_at === 'string' ? o.expires_at : null,
  };
}

export function claimStateFromResult(r: ClaimResult): ClaimState {
  return r.ok ? 'mine' : 'other';
}

/** Actions are locked only when a colleague demonstrably holds the call. Unknown never locks. */
export function isLockedByOther(state: ClaimState): boolean {
  return state === 'other';
}
