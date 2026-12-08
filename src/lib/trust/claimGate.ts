import { CLAIM_BY_ID, MAX_REVIEW_AGE_DAYS, type Claim, type ClaimEvidence, type ClaimStatus } from '@/lib/trust/claims';

/**
 * Evidence gate for public Trust Center / Security copy (pure, no React).
 *
 * A claim is LIVE only when its register entry exists AND status === 'verified' AND it has an evidence link
 * (internal path or https URL) AND an owner AND valid dates AND is not expired. Anything else fails closed:
 * the page shows the register's own "in progress" wording instead of the claim.
 *
 * Expiry: daysLeft >= 0 means live (0 = last live day), daysLeft < 0 means expired.
 *  - review age:  daysLeft = MAX_REVIEW_AGE_DAYS - ageInDays            (same rule as isStale() in claims.ts)
 *  - expiresOn:   daysLeft = (days until expiresOn) - 1                 (expiresOn itself is the first expired day,
 *                 same as docs/compliance/claims-gate.md: "today or earlier = expired")
 */

/** TODO(owner): approve this wording. Shown when a claim has no register entry, or a verified entry is no longer live and has no inProgressStatement. */
export const IN_PROGRESS_FALLBACK = 'This statement is being documented. It will be published here once supporting evidence is on file.';

export interface PillarClaim {
  claimId: string;
  /** Neutral heading shown instead of the assertive title while the claim is not live. */
  topic: string;
}

/** Page pillar title -> register entry. A title that is not listed is treated as a MISSING entry (fails closed). */
export const PILLAR_CLAIMS: Readonly<Record<string, PillarClaim>> = {
  'Encryption in transit and at rest': { claimId: 'security.encryption', topic: 'Encryption' },
  'Isolated by account, by design': { claimId: 'security.tenant-isolation', topic: 'Account isolation' },
  'Role-based team access': { claimId: 'security.role-based-access', topic: 'Team access' },
  'You control what Vireek says and does': { claimId: 'security.customer-controls', topic: 'Your controls' },
  'Clear data-handling documentation': { claimId: 'trust.data-handling-docs', topic: 'Data-handling documentation' },
};

/** Every register id the public Trust/Security pages depend on (used by the staff banner and by tests). */
export const GATED_CLAIM_IDS: readonly string[] = [...Object.values(PILLAR_CLAIMS).map((p) => p.claimId), 'security.pentest'];

export type NotLiveReason = 'missing' | 'not_verified' | 'no_evidence' | 'no_owner' | 'invalid_date' | 'expired';

export type ClaimLiveness =
  | { live: true; claim: Claim; daysLeft: number }
  | { live: false; reason: NotLiveReason; claim?: Claim; daysLeft?: number };

const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const dayNum = (ms: number): number => Math.floor(ms / DAY_MS);
const parseDay = (iso: string): number | null => {
  if (!DATE_RE.test(iso)) return null;
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(t) ? null : dayNum(t);
};

export const isSafeEvidenceHref = (href: string | undefined): boolean => {
  const h = (href ?? '').trim();
  return (h.startsWith('/') && !h.startsWith('//')) || h.startsWith('https://');
};

/** Days of validity left (>= 0 live, < 0 expired), or null when a date is malformed. */
export function daysLeft(claim: Claim, now: Date): number | null {
  const today = dayNum(now.getTime());
  const reviewed = parseDay(claim.reviewedOn);
  if (reviewed === null) return null;
  let left = MAX_REVIEW_AGE_DAYS - (today - reviewed);
  if (claim.expiresOn !== undefined) {
    const exp = parseDay(claim.expiresOn);
    if (exp === null) return null;
    left = Math.min(left, exp - today - 1);
  }
  return left;
}

export function claimLiveness(id: string, now: Date = new Date(), claims: Readonly<Record<string, Claim>> = CLAIM_BY_ID): ClaimLiveness {
  const claim = Object.prototype.hasOwnProperty.call(claims, id) ? claims[id] : undefined;
  if (!claim) return { live: false, reason: 'missing' };
  if (claim.status !== 'verified') return { live: false, reason: 'not_verified', claim };
  if (!claim.evidence || !claim.evidence.label?.trim() || !isSafeEvidenceHref(claim.evidence.href)) return { live: false, reason: 'no_evidence', claim };
  if (!claim.owner?.trim()) return { live: false, reason: 'no_owner', claim };
  const left = daysLeft(claim, now);
  if (left === null) return { live: false, reason: 'invalid_date', claim };
  if (left < 0) return { live: false, reason: 'expired', claim, daysLeft: left };
  return { live: true, claim, daysLeft: left };
}

export interface ResolvedTrustClaim {
  live: boolean;
  liveness: ClaimLiveness;
  /** Register wording to show when not live. null when live (the page's own approved copy is used). */
  text: string | null;
  /** Badge to show: the entry's own status when it is not 'verified', otherwise 'in_progress'. */
  displayStatus: ClaimStatus;
  evidence?: ClaimEvidence;
  owner?: string;
}

export function resolveTrustClaim(id: string, now: Date = new Date(), claims: Readonly<Record<string, Claim>> = CLAIM_BY_ID): ResolvedTrustClaim {
  const liveness = claimLiveness(id, now, claims);
  if (liveness.live) return { live: true, liveness, text: null, displayStatus: 'verified', evidence: liveness.claim.evidence, owner: liveness.claim.owner };
  const c = liveness.claim;
  // A non-verified entry already carries honest wording (in progress / planned / not held). A verified-but-not-live entry must
  // never keep asserting itself, so it falls back to its inProgressStatement, then to the shared fallback.
  const text = c && c.status !== 'verified' ? c.statement : (c?.inProgressStatement?.trim() || IN_PROGRESS_FALLBACK);
  return { live: false, liveness, text, displayStatus: c && c.status !== 'verified' ? c.status : 'in_progress', owner: c?.owner };
}

export interface AttentionItem {
  id: string;
  state: 'expired' | 'expiring' | 'incomplete' | 'missing';
  owner?: string;
  /** Negative = days since expiry. Absent for missing/incomplete entries. */
  daysLeft?: number;
  reason: NotLiveReason | 'expiring_soon';
}

/**
 * Staff view: verified claims that are expired, expiring within `windowDays`, or verified but incomplete,
 * plus any gated id that has no register entry at all. Most urgent first.
 */
export function claimsNeedingAttention(
  now: Date = new Date(),
  windowDays = 30,
  claims: Readonly<Record<string, Claim>> = CLAIM_BY_ID,
  gatedIds: readonly string[] = GATED_CLAIM_IDS,
): AttentionItem[] {
  const out: AttentionItem[] = [];
  const seen = new Set<string>();
  for (const c of Object.values(claims)) {
    if (c.status !== 'verified') continue;
    seen.add(c.id);
    const l = claimLiveness(c.id, now, claims);
    if (l.live) {
      if (l.daysLeft <= windowDays) out.push({ id: c.id, state: 'expiring', owner: c.owner, daysLeft: l.daysLeft, reason: 'expiring_soon' });
    } else {
      out.push({ id: c.id, state: l.reason === 'expired' ? 'expired' : 'incomplete', owner: c.owner, daysLeft: l.daysLeft, reason: l.reason });
    }
  }
  for (const id of gatedIds) if (!seen.has(id) && !Object.prototype.hasOwnProperty.call(claims, id)) out.push({ id, state: 'missing', reason: 'missing' });
  const rank = { expired: 0, missing: 1, incomplete: 2, expiring: 3 } as const;
  return out.sort((a, b) => rank[a.state] - rank[b.state] || (a.daysLeft ?? 0) - (b.daysLeft ?? 0) || a.id.localeCompare(b.id));
}
