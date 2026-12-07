import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  NO_TIER_SCOPE,
  canDecide,
  canRequestTier,
  cleanTierError,
  describeCheck,
  parseDefinitions,
  parseEvaluation,
  parseMyTier,
  parseStaffRequests,
  reasonProblem,
  requirementsSummary,
  type MyTier,
  type TierEvaluation,
} from './partnerTiers';
import { PARTNER_REF_MAX_AGE_MS } from './partnerPortal';

const evalOf = (over: Partial<Record<string, unknown>> = {}) => ({
  tier: 'agency', label: 'Agency', configured: true, met: true, default_revenue_share_pct: null,
  checks: [{ key: 'min_active_referrals', required: 5, actual: 7, met: true }],
  ...over,
});

const myTier = (over: Partial<Record<string, unknown>> = {}) => ({
  has_scope: true, partner_id: 'p1', is_owner: true, can_view_commissions: true,
  current: { slug: 'affiliate', label: 'Affiliate', configured: false },
  metrics: { active_referrals: 7, active_mrr_cents: 59700, tenure_days: 90, certified: true, has_active_agreement: false },
  available: [evalOf()], pending: null, history: [],
  ...over,
});

describe('parseMyTier', () => {
  it('parses an owner payload', () => {
    const t = parseMyTier(myTier());
    expect(t.hasScope).toBe(true);
    expect(t.isOwner).toBe(true);
    expect(t.metrics?.activeReferrals).toBe(7);
    expect(t.available).toHaveLength(1);
  });
  it('fails closed on anything unexpected', () => {
    for (const bad of [null, undefined, 'x', [], {}, { has_scope: false }, { has_scope: true }, { has_scope: 'true', partner_id: 'p' }]) {
      expect(parseMyTier(bad)).toEqual(NO_TIER_SCOPE);
    }
  });
  it('never grants owner or commission rights from non-boolean values', () => {
    const t = parseMyTier(myTier({ is_owner: 'yes', can_view_commissions: 1 }));
    expect(t.isOwner).toBe(false);
    expect(t.canViewCommissions).toBe(false);
  });
  it('keeps hidden money as null, not zero', () => {
    const t = parseMyTier(myTier({ metrics: { active_referrals: 2, tenure_days: 5, certified: false, has_active_agreement: false } }));
    expect(t.metrics?.activeMrrCents).toBeNull();
  });
  it('drops malformed history rows', () => {
    const t = parseMyTier(myTier({ history: [{ id: 'r1', status: 'approved', from_tier: 'a', to_tier: 'b' }, { id: 'r2', status: 'weird' }, null] }));
    expect(t.history.map((h) => h.id)).toEqual(['r1']);
  });
});

describe('parseEvaluation', () => {
  it('an unconfirmed tier is never "met", whatever the payload says', () => {
    const e = parseEvaluation(evalOf({ configured: false, met: true }));
    expect(e?.met).toBeNull();
  });
  it('a missing or non-true `met` on a check counts as not met', () => {
    const e = parseEvaluation(evalOf({ checks: [{ key: 'min_tenure_days', required: 30, actual: 40, met: 'true' }] }));
    expect(e?.checks[0].met).toBe(false);
  });
  it('ignores unknown check keys and rows without a tier', () => {
    expect(parseEvaluation(evalOf({ checks: [{ key: 'something_else', met: true }] }))?.checks).toEqual([]);
    expect(parseEvaluation({ label: 'x' })).toBeNull();
  });
});

describe('canRequestTier', () => {
  const base = parseMyTier(myTier());
  const e = parseEvaluation(evalOf()) as TierEvaluation;
  it('owner, nothing pending, confirmed and met', () => expect(canRequestTier(base, e)).toBe(true));
  it('not for members', () => expect(canRequestTier({ ...base, isOwner: false }, e)).toBe(false));
  it('not while a request is pending', () => {
    const pending: MyTier = { ...base, pending: { id: 'r', fromTier: 'a', toTier: 'b', initiatedBy: 'partner', status: 'pending', reason: null, decisionReason: null, createdAt: '', decidedAt: null } };
    expect(canRequestTier(pending, e)).toBe(false);
  });
  it('not when requirements are unmet, unknown or unconfirmed', () => {
    expect(canRequestTier(base, { ...e, met: false })).toBe(false);
    expect(canRequestTier(base, { ...e, met: null })).toBe(false);
    expect(canRequestTier(base, { ...e, configured: false })).toBe(false);
  });
  it('not without scope', () => expect(canRequestTier(NO_TIER_SCOPE, e)).toBe(false));
});

describe('describeCheck / requirementsSummary', () => {
  it('formats counts, money and booleans', () => {
    expect(describeCheck({ key: 'min_active_referrals', required: 5, actual: 3, met: false })).toBe('Active referrals: 3 of 5');
    expect(describeCheck({ key: 'min_active_mrr_cents', required: 100000, actual: 59700, met: false })).toBe('Active recurring revenue: $597 of $1,000');
    expect(describeCheck({ key: 'requires_certification', required: true, actual: false, met: false })).toBe('Partner certification: not done yet');
  });
  it('summarises honestly', () => {
    expect(requirementsSummary(parseEvaluation(evalOf({ configured: false })) as TierEvaluation)).toMatch(/not published/);
    expect(requirementsSummary(parseEvaluation(evalOf({ checks: [] })) as TierEvaluation)).toMatch(/No additional/);
    expect(requirementsSummary(parseEvaluation(evalOf({ met: false })) as TierEvaluation)).toMatch(/not met/);
  });
});

describe('staff requests', () => {
  const row = (over: Partial<Record<string, unknown>> = {}) => ({
    id: 'r1', partner_id: 'p1', company_name: 'Acme', from_tier: 'affiliate', to_tier: 'agency', initiated_by: 'partner',
    requested_by_me: false, reason: 'Grew past the threshold', evidence: { evaluation: evalOf() }, requirements_met: true,
    override_requirements: false, status: 'pending', created_at: '2029-03-01T00:00:00Z', ...over,
  });
  it('parses and exposes the stored evaluation', () => {
    const [r] = parseStaffRequests([row()]);
    expect(r.companyName).toBe('Acme');
    expect(r.evaluation?.tier).toBe('agency');
  });
  it('four eyes: the maker cannot decide, nobody decides a closed request', () => {
    expect(canDecide(parseStaffRequests([row()])[0])).toBe(true);
    expect(canDecide(parseStaffRequests([row({ requested_by_me: true })])[0])).toBe(false);
    expect(canDecide(parseStaffRequests([row({ status: 'approved' })])[0])).toBe(false);
  });
  it('non-arrays give an empty list', () => expect(parseStaffRequests(null)).toEqual([]));
});

describe('parseDefinitions', () => {
  it('defaults to the safe state: unconfirmed, inactive-by-omission fields false', () => {
    const [d] = parseDefinitions([{ slug: 'affiliate', label: 'Affiliate', active: true }]);
    expect(d.configStatus).toBe('todo_owner');
    expect(d.minActiveReferrals).toBeNull();
    expect(d.requiresCertification).toBe(false);
  });
});

describe('reasonProblem / cleanTierError', () => {
  it('enforces the same 10..1000 bounds as the database', () => {
    expect(reasonProblem('short')).not.toBeNull();
    expect(reasonProblem('long enough reason')).toBeNull();
    expect(reasonProblem('x'.repeat(1001))).not.toBeNull();
  });
  it('strips the guardrail prefix and hides internals', () => {
    expect(cleanTierError('tier_guardrail: a tier change request is already pending.')).toBe('a tier change request is already pending.');
    expect(cleanTierError('stale_tier_request: this request has already been decided.')).toBe('this request has already been decided.');
    expect(cleanTierError('Staff only.')).toBe('Staff only.');
  });
});

describe('SQL stays in sync with the TypeScript', () => {
  const read = (f: string) => readFileSync(resolve(process.cwd(), 'supabase/migrations', f), 'utf8');
  it('reason bounds match the migration', () => {
    const sql = read('20290315000000_partner_tiers.sql');
    expect(sql).toMatch(/char_length\(reason\) BETWEEN 10 AND 1000/);
  });
  it('attribution window equals the browser-side tracking window', () => {
    const sql = read('20290315000100_partner_attribution_hardening.sql');
    const m = /FUNCTION public\.partner_attribution_window_days\(\)[\s\S]*?SELECT (\d+)/.exec(sql);
    expect(m ? Number(m[1]) : null).toBe(PARTNER_REF_MAX_AGE_MS / (24 * 60 * 60 * 1000));
  });
  it('the old, unauthenticated 3-argument attribution function is dropped', () => {
    const sql = read('20290315000100_partner_attribution_hardening.sql');
    expect(sql).toMatch(/DROP FUNCTION IF EXISTS public\.attribute_partner_referral\(text, uuid, text\);/);
  });
  it('no tier requirement value is pre-filled (TODO(owner))', () => {
    const sql = read('20290315000000_partner_tiers.sql');
    const seed = /INSERT INTO public\.partner_tier_definitions \(slug, label, sort_order, notes\) VALUES[\s\S]*?ON CONFLICT/.exec(sql);
    expect(seed).not.toBeNull();
    expect(seed![0]).not.toMatch(/min_active|default_revenue_share|confirmed/);
  });
});
