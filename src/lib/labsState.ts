export type LabStatus = 'experimental' | 'beta' | 'stable' | 'graduated';
export interface LabRow { path: string; owner_name: string; status: LabStatus; expires_at: string; extensions: number; evidence: string | null; retired_at: string | null; category?: string | null }

export function labState(r: LabRow | undefined, now = Date.now()) {
  if (!r) return 'unset';
  if (r.retired_at) return 'retired';
  if (r.status === 'stable' || r.status === 'graduated') return r.status;
  return Date.parse(r.expires_at) < now ? 'expired' : r.status;
}

/** Due for review: not retired, not final, expiring within 30 days or already expired. */
export function needsReview(r: LabRow | undefined, now = Date.now()) {
  const s = labState(r, now);
  return !!r && (s === 'expired' || ((s === 'experimental' || s === 'beta') && Date.parse(r.expires_at) - now <= 30 * 864e5));
}
