import { describe, expect, it } from 'vitest';
import {
  GATED_CLAIM_IDS,
  IN_PROGRESS_FALLBACK,
  PILLAR_CLAIMS,
  claimLiveness,
  claimsNeedingAttention,
  daysLeft,
  isSafeEvidenceHref,
  resolveTrustClaim,
} from '@/lib/trust/claimGate';
import { CLAIM_BY_ID, CLAIMS, MAX_REVIEW_AGE_DAYS, validateClaims, type Claim } from '@/lib/trust/claims';

const NOW = new Date('2026-12-06T12:00:00Z');
const base: Claim = {
  id: 'test.claim', category: 'security', statement: 'Verified wording.', status: 'verified', kind: 'fact',
  evidence: { label: 'Whitepaper', href: '/security/whitepaper' }, reviewedOn: '2026-12-01', owner: 'owner-a',
};
const reg = (...cs: Claim[]): Record<string, Claim> => Object.fromEntries(cs.map((c) => [c.id, c]));
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString().slice(0, 10);

describe('claimLiveness: missing and incomplete entries fail closed', () => {
  it('missing entry', () => {
    expect(claimLiveness('nope', NOW, reg(base))).toEqual({ live: false, reason: 'missing' });
  });
  it('does not resolve inherited object keys as entries', () => {
    for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) expect(claimLiveness(id, NOW, reg(base)).live).toBe(false);
  });
  it('non-verified statuses are never live', () => {
    for (const status of ['in_progress', 'planned', 'not_held'] as const) {
      expect(claimLiveness(base.id, NOW, reg({ ...base, status }))).toMatchObject({ live: false, reason: 'not_verified' });
    }
  });
  it('verified without an evidence link, with a blank label, or with an unsafe/protocol-relative link', () => {
    for (const evidence of [undefined, { label: 'x', href: '' }, { label: '  ', href: '/ok' }, { label: 'x', href: 'javascript:alert(1)' }, { label: 'x', href: '//evil.example' }, { label: 'x', href: 'http://plain.example' }]) {
      expect(claimLiveness(base.id, NOW, reg({ ...base, evidence })), JSON.stringify(evidence)).toMatchObject({ live: false, reason: 'no_evidence' });
    }
  });
  it('verified without an owner', () => {
    expect(claimLiveness(base.id, NOW, reg({ ...base, owner: '  ' }))).toMatchObject({ live: false, reason: 'no_owner' });
  });
  it('malformed dates', () => {
    expect(claimLiveness(base.id, NOW, reg({ ...base, reviewedOn: '12/01/2026' }))).toMatchObject({ live: false, reason: 'invalid_date' });
    expect(claimLiveness(base.id, NOW, reg({ ...base, expiresOn: 'soon' }))).toMatchObject({ live: false, reason: 'invalid_date' });
  });
});

describe('claimLiveness: expiry', () => {
  it('is live with evidence, owner and a recent review', () => {
    const l = claimLiveness(base.id, NOW, reg(base));
    expect(l.live).toBe(true);
    expect(l.live && l.daysLeft).toBe(MAX_REVIEW_AGE_DAYS - 5);
  });
  it('review age: last live day is exactly MAX_REVIEW_AGE_DAYS old, the next day is expired (same as isStale)', () => {
    const last = claimLiveness(base.id, NOW, reg({ ...base, reviewedOn: daysAgo(MAX_REVIEW_AGE_DAYS) }));
    expect(last.live).toBe(true);
    expect(last.live && last.daysLeft).toBe(0);
    const expired = claimLiveness(base.id, NOW, reg({ ...base, reviewedOn: daysAgo(MAX_REVIEW_AGE_DAYS + 1) }));
    expect(expired).toMatchObject({ live: false, reason: 'expired', daysLeft: -1 });
  });
  it('expiresOn: the day before is the last live day; the day itself and later are expired', () => {
    expect(claimLiveness(base.id, NOW, reg({ ...base, expiresOn: '2026-12-07' }))).toMatchObject({ live: true, daysLeft: 0 });
    expect(claimLiveness(base.id, NOW, reg({ ...base, expiresOn: '2026-12-06' }))).toMatchObject({ live: false, reason: 'expired', daysLeft: -1 });
    expect(claimLiveness(base.id, NOW, reg({ ...base, expiresOn: '2026-11-01' }))).toMatchObject({ live: false, reason: 'expired' });
  });
  it('the earlier of review age and expiresOn wins', () => {
    expect(daysLeft({ ...base, reviewedOn: '2026-12-05', expiresOn: '2026-12-16' }, NOW)).toBe(9);
    expect(daysLeft({ ...base, reviewedOn: daysAgo(170), expiresOn: '2027-12-01' }, NOW)).toBe(10);
  });
});

describe('resolveTrustClaim: what the page may show', () => {
  it('live: no replacement text, the page keeps its approved copy, evidence + owner are exposed', () => {
    const r = resolveTrustClaim(base.id, NOW, reg(base));
    expect(r).toMatchObject({ live: true, text: null, displayStatus: 'verified', owner: 'owner-a', evidence: base.evidence });
  });
  it('expired verified claim stops asserting itself: shows inProgressStatement, else the shared fallback', () => {
    const expired = { ...base, reviewedOn: '2025-01-01' };
    expect(resolveTrustClaim(base.id, NOW, reg(expired))).toMatchObject({ live: false, text: IN_PROGRESS_FALLBACK, displayStatus: 'in_progress' });
    expect(resolveTrustClaim(base.id, NOW, reg({ ...expired, inProgressStatement: 'Being re-reviewed.' }))).toMatchObject({ text: 'Being re-reviewed.' });
    expect(resolveTrustClaim(base.id, NOW, reg(expired)).text).not.toBe(base.statement);
  });
  it('missing entry shows the fallback wording and an in-progress badge', () => {
    expect(resolveTrustClaim('nope', NOW, reg(base))).toMatchObject({ live: false, text: IN_PROGRESS_FALLBACK, displayStatus: 'in_progress' });
  });
  it('a non-verified entry shows its own register wording and status', () => {
    const planned: Claim = { ...base, status: 'planned', statement: 'A test is planned.' };
    expect(resolveTrustClaim(base.id, NOW, reg(planned))).toMatchObject({ live: false, text: 'A test is planned.', displayStatus: 'planned' });
  });
});

describe('isSafeEvidenceHref', () => {
  it('accepts internal paths and https only', () => {
    expect(isSafeEvidenceHref('/sla')).toBe(true);
    expect(isSafeEvidenceHref('https://example.com/r.pdf')).toBe(true);
    for (const h of ['', undefined, '//x.y', 'http://x.y', 'javascript:1', 'data:text/html,1', 'mailto:a@b.c']) expect(isSafeEvidenceHref(h as string | undefined)).toBe(false);
  });
});

describe('claimsNeedingAttention (staff banner)', () => {
  it('reports expired, expiring-soon, incomplete and missing gated ids, most urgent first; ignores healthy and non-verified entries', () => {
    const healthy = { ...base, id: 'a.healthy' };
    const expired = { ...base, id: 'b.expired', reviewedOn: '2025-01-01' };
    const soon = { ...base, id: 'c.soon', reviewedOn: daysAgo(MAX_REVIEW_AGE_DAYS - 7) };
    const incomplete = { ...base, id: 'd.incomplete', evidence: undefined };
    const planned: Claim = { ...base, id: 'e.planned', status: 'planned' };
    const items = claimsNeedingAttention(NOW, 30, reg(healthy, expired, soon, incomplete, planned), ['a.healthy', 'x.missing']);
    expect(items.map((i) => [i.id, i.state])).toEqual([['b.expired', 'expired'], ['x.missing', 'missing'], ['d.incomplete', 'incomplete'], ['c.soon', 'expiring']]);
    expect(items.find((i) => i.id === 'c.soon')?.daysLeft).toBe(7);
    expect(items.find((i) => i.id === 'b.expired')?.owner).toBe('owner-a');
  });
  it('returns nothing when everything is live and far from expiry', () => {
    expect(claimsNeedingAttention(NOW, 30, reg(base), [base.id])).toEqual([]);
  });
  it('honours the warning window', () => {
    const c = { ...base, reviewedOn: daysAgo(MAX_REVIEW_AGE_DAYS - 20) };
    expect(claimsNeedingAttention(NOW, 10, reg(c), [])).toEqual([]);
    expect(claimsNeedingAttention(NOW, 30, reg(c), [])).toHaveLength(1);
  });
});

describe('the real register behind /trust and /security', () => {
  it('has an entry for every gated id and for every pillar mapping', () => {
    for (const id of GATED_CLAIM_IDS) expect(CLAIM_BY_ID[id], id).toBeDefined();
    for (const p of Object.values(PILLAR_CLAIMS)) expect(CLAIM_BY_ID[p.claimId], p.claimId).toBeDefined();
  });
  it('stays internally consistent', () => {
    expect(validateClaims(CLAIMS, NOW)).toEqual([]);
  });
  it('never marks a gated claim verified without an evidence link and owner', () => {
    for (const id of GATED_CLAIM_IDS) {
      const c = CLAIM_BY_ID[id];
      if (c.status === 'verified') {
        expect(c.evidence?.href, id).toBeTruthy();
        expect(c.owner.trim(), id).not.toBe('');
      }
    }
  });
  it('shows register wording, never page copy, for every gated claim that is not live', () => {
    for (const id of GATED_CLAIM_IDS) {
      const r = resolveTrustClaim(id, NOW);
      if (!r.live) expect(r.text && r.text.length > 0, id).toBe(true);
    }
  });
});
