import { getClaim, isStale, type ClaimStatus } from '@/lib/trust/claims';

/** Status shown on the Trust Center. A "verified" claim past its review window is never shown as verified. */
export function hubStatus(id: string, now: Date = new Date()): ClaimStatus {
  const claim = getClaim(id);
  return claim.status === 'verified' && isStale(claim, now) ? 'in_progress' : claim.status;
}
