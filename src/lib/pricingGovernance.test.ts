import { describe, it, expect } from 'vitest';
import {
  draftToPayload,
  emptyDraft,
  formatItemValue,
  governanceErrorMessage,
  isForbidden,
  majorToMinor,
  parseChangeDetail,
  parseEntitlementLog,
  parseLooseScalar,
  parsePricingChanges,
  parsePricingItem,
  type ItemDraft,
} from './pricingGovernance';

const money = (v: number, c: string) => `${c} ${v.toFixed(2)}`;

const changeRow = {
  id: 'c1', change_ref: 'PC-2026-0001', kind: 'change', title: 'Raise starter', summary: 'Starter price moves.',
  affected_plans: ['starter'], grandfathering: 'grandfathered', notice_required: true, notice_days: 30, counsel_review: 'completed',
  effective_date: '2027-02-01', status: 'proposed', requested_by_email: 'a@x.test', requested_at: '2026-12-01T10:00:00Z',
  approved_by_email: null, approved_at: null, decision_note: null, git_commit: null,
};

describe('majorToMinor', () => {
  it('converts with integer arithmetic', () => {
    expect(majorToMinor('109')).toBe(10900);
    expect(majorToMinor('109.5')).toBe(10950);
    expect(majorToMinor('109.05')).toBe(10905);
    expect(majorToMinor('0.1')).toBe(10);
    expect(majorToMinor(' 19.99 ')).toBe(1999);
  });
  it('rejects anything that is not a plain amount', () => {
    for (const bad of ['', '-5', '1.234', '1,5', 'abc', '1e3', '12345678901']) expect(majorToMinor(bad)).toBeNull();
  });
});

describe('parseLooseScalar', () => {
  it('reads null, booleans, numbers and text', () => {
    expect(parseLooseScalar('Unlimited')).toBeNull();
    expect(parseLooseScalar('none')).toBeNull();
    expect(parseLooseScalar('TRUE')).toBe(true);
    expect(parseLooseScalar('15')).toBe(15);
    expect(parseLooseScalar('professional')).toBe('professional');
    expect(parseLooseScalar('   ')).toBeUndefined();
  });
});

describe('draftToPayload', () => {
  const base: ItemDraft = { ...emptyDraft(), planId: 'starter', fieldKey: 'monthly', oldText: '99', newText: '109', reason: 'Cost increase, owner decision' };

  it('builds a price line in minor units', () => {
    const r = draftToPayload(base);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.payload).toEqual({ subject_kind: 'plan_price', plan_id: 'starter', field_key: 'monthly', old: 9900, new: 10900, reason: 'Cost increase, owner decision', unit: 'minor_units', currency: 'usd' });
  });
  it('builds a limit line with unlimited as JSON null and keeps a Stripe note', () => {
    const r = draftToPayload({ ...base, subjectKind: 'plan_limit', fieldKey: 'seats', oldText: '2', newText: 'unlimited', stripePriceId: 'price_ABC12345' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.payload.new).toBeNull();
      expect(r.payload.old).toBe(2);
      expect(r.payload.stripe_price_id).toBe('price_ABC12345');
      expect(r.payload.unit).toBeUndefined();
    }
  });
  it('refuses a line that changes nothing', () => {
    const r = draftToPayload({ ...base, oldText: '99', newText: '99.00' });
    expect(r.ok).toBe(false);
    const l = draftToPayload({ ...base, subjectKind: 'plan_limit', oldText: '5', newText: '5' });
    expect(l.ok).toBe(false);
  });
  it('refuses bad input before it reaches the database', () => {
    expect(draftToPayload({ ...base, fieldKey: '9bad' }).ok).toBe(false);
    expect(draftToPayload({ ...base, reason: 'short' }).ok).toBe(false);
    expect(draftToPayload({ ...base, newText: '109.999' }).ok).toBe(false);
    expect(draftToPayload({ ...base, currency: 'dollars' }).ok).toBe(false);
    expect(draftToPayload({ ...base, stripePriceId: 'sk_live_secret' }).ok).toBe(false);
    expect(draftToPayload({ ...base, subjectKind: 'plan_limit', oldText: '', newText: '3' }).ok).toBe(false);
  });
});

describe('parsers', () => {
  it('parses a valid change and drops malformed ones', () => {
    const rows = parsePricingChanges([changeRow, { ...changeRow, id: 'c2', status: 'hacked' }, null, 'x']);
    expect(rows).toHaveLength(1);
    expect(rows[0].changeRef).toBe('PC-2026-0001');
    expect(rows[0].noticeDays).toBe(30);
    expect(parsePricingChanges({})).toEqual([]);
  });
  it('parses detail with items and refuses non-scalar values', () => {
    const item = { id: 'i1', subject_kind: 'plan_price', plan_id: 'starter', field_key: 'monthly', old_value: 9900, new_value: 10900, unit: 'minor_units', currency: 'usd', reason: 'Cost increase', stripe_price_id: null, created_by_email: 'a@x.test', created_at: '2026-12-01T10:00:00Z' };
    const d = parseChangeDetail({ change: changeRow, items: [item, { ...item, id: 'i2', old_value: { a: 1 } }] });
    expect(d?.items).toHaveLength(1);
    expect(parsePricingItem({ ...item, subject_kind: 'weird' })).toBeNull();
    expect(parseChangeDetail({ change: { nope: 1 }, items: [] })).toBeNull();
  });
  it('parses the entitlement log including object values', () => {
    const rows = parseEntitlementLog([
      { id: 'l1', account_id: 'u1', field_key: 'custom_limits', old_value: null, new_value: { seats: 20 }, actor_kind: 'staff', actor_email: 's@x.test', reason: 'Contract', pricing_change_ref: 'PC-2026-0002', created_at: '2026-12-02T09:00:00Z' },
      { id: 'l2', account_id: 'u1', field_key: 'plan', actor_kind: 'robot', created_at: '2026-12-02T09:00:00Z' },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].newValue).toEqual({ seats: 20 });
  });
});

describe('formatItemValue', () => {
  const price = { unit: 'minor_units' as const, currency: 'usd', subjectKind: 'plan_price' as const };
  it('shows money in major units and limits plainly', () => {
    expect(formatItemValue(10900, price, money)).toBe('USD 109.00');
    expect(formatItemValue(null, { unit: 'count', currency: null, subjectKind: 'plan_limit' }, money)).toBe('Unlimited / none');
    expect(formatItemValue(300, { unit: 'minutes', currency: null, subjectKind: 'plan_allowance' }, money)).toBe('300 min');
    expect(formatItemValue(true, { unit: 'boolean', currency: null, subjectKind: 'plan_feature' }, money)).toBe('Yes');
  });
});

describe('errors', () => {
  it('maps known database error codes to plain sentences', () => {
    expect(governanceErrorMessage({ message: 'two_person_rule', code: '42501' })).toContain('second person');
    expect(governanceErrorMessage({ message: 'items_required' })).toContain('at least one');
    expect(governanceErrorMessage({ code: '23505', message: 'duplicate key value violates unique constraint "x"' })).toContain('twice');
  });
  it('never leaks raw database text', () => {
    expect(governanceErrorMessage({ message: 'relation "secret_table" does not exist', code: '42P01' })).toBe('Could not complete the action. Try again.');
    expect(governanceErrorMessage(undefined)).toBe('Could not complete the action. Try again.');
  });
  it('detects a forbidden response', () => {
    expect(isForbidden({ code: '42501', message: 'forbidden' })).toBe(true);
    expect(isForbidden({ code: '500', message: 'boom' })).toBe(false);
  });
});
