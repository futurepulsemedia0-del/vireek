import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  MAX_LIST_PRICE_CENTS,
  computePartnerQuote,
  type QuoteRefusalReason,
  type ResellerDiscountRule,
} from './resellerPricing';

// Illustrative numbers for the tests only. They are NOT Vireek's margins (those are TODO(owner)).
const rule = (over: Partial<ResellerDiscountRule> = {}): ResellerDiscountRule => ({
  tier: 'agency',
  active: true,
  margin_pct: 20,
  floor_pct_of_list: 70,
  ...over,
});

describe('computePartnerQuote: standard price', () => {
  it('takes the margin off the list price', () => {
    expect(computePartnerQuote({ rule: rule(), listPriceCents: 10_000 })).toMatchObject({
      status: 'ok',
      standard_price_cents: 8_000,
      floor_price_cents: 7_000,
      partner_price_cents: 8_000,
      discount_cents: 2_000,
      floor_applied: false,
      requested: false,
    });
  });
  it('rounds the standard price half up, to whole cents', () => {
    // 999 x 0.875 = 874.125 -> 874 ; 1001 x 0.5 = 500.5 -> 501
    expect(computePartnerQuote({ rule: rule({ margin_pct: 12.5, floor_pct_of_list: 50 }), listPriceCents: 999 }))
      .toMatchObject({ standard_price_cents: 874 });
    expect(computePartnerQuote({ rule: rule({ margin_pct: 50, floor_pct_of_list: 50 }), listPriceCents: 1_001 }))
      .toMatchObject({ standard_price_cents: 501 });
  });
  it('handles a zero margin (partner pays list)', () => {
    expect(computePartnerQuote({ rule: rule({ margin_pct: 0, floor_pct_of_list: 100 }), listPriceCents: 4_999 }))
      .toMatchObject({ partner_price_cents: 4_999, discount_cents: 0 });
  });
});

describe('computePartnerQuote: price floor', () => {
  it('lifts the price to the floor when rounding would put the margin price 1 cent under it', () => {
    // margin + floor = 100%: at list = 1 cent the standard price rounds down while the floor rounds up
    const r = rule({ margin_pct: 66.67, floor_pct_of_list: 33.33 });
    const q = computePartnerQuote({ rule: r, listPriceCents: 1 });
    // standard = round(0.3333) = 0, floor = ceil(0.3333) = 1 -> floor wins
    expect(q).toMatchObject({ status: 'ok', standard_price_cents: 0, floor_price_cents: 1, partner_price_cents: 1, floor_applied: true });
  });
  it('accepts a requested price at the floor and refuses one cent below', () => {
    expect(computePartnerQuote({ rule: rule(), listPriceCents: 10_000, requestedPriceCents: 7_000 }))
      .toMatchObject({ status: 'ok', partner_price_cents: 7_000, requested: true });
    expect(computePartnerQuote({ rule: rule(), listPriceCents: 10_000, requestedPriceCents: 6_999 }))
      .toEqual({ status: 'refused', reason: 'below_floor', floor_price_cents: 7_000 });
  });
  it('rounds the floor UP so it is never below floor% of list', () => {
    // 70% of 1001 = 700.7 -> floor 701
    expect(computePartnerQuote({ rule: rule(), listPriceCents: 1_001, requestedPriceCents: 700 }))
      .toEqual({ status: 'refused', reason: 'below_floor', floor_price_cents: 701 });
  });
  it('accepts a requested price between floor and standard (deeper discount, still above the floor)', () => {
    expect(computePartnerQuote({ rule: rule(), listPriceCents: 10_000, requestedPriceCents: 7_500 }))
      .toMatchObject({ status: 'ok', partner_price_cents: 7_500, discount_cents: 2_500 });
  });
  it('refuses a requested price above the list price', () => {
    expect(computePartnerQuote({ rule: rule(), listPriceCents: 10_000, requestedPriceCents: 10_001 }))
      .toMatchObject({ status: 'refused', reason: 'above_list' });
  });
  it('never returns a price below the floor for any list price / margin / floor combination (sweep)', () => {
    for (const [margin, floor] of [[0, 100], [10, 90], [33.33, 66.67], [12.5, 80], [99.99, 0.01], [50, 25.5]] as const) {
      for (const list of [1, 2, 3, 7, 99, 100, 101, 999, 1_001, 12_345, 99_999, 1_000_000_000]) {
        const q = computePartnerQuote({ rule: rule({ margin_pct: margin, floor_pct_of_list: floor }), listPriceCents: list });
        expect(q.status).toBe('ok');
        if (q.status === 'ok') {
          expect(q.partner_price_cents).toBeGreaterThanOrEqual(q.floor_price_cents);
          expect(q.partner_price_cents).toBeLessThanOrEqual(list);
          expect(q.floor_price_cents * 10_000).toBeGreaterThanOrEqual(list * Math.round(floor * 100));
        }
      }
    }
  });
});

describe('computePartnerQuote: fails closed', () => {
  const refused = (reason: QuoteRefusalReason) => ({ status: 'refused', reason });
  it('unknown tier', () => {
    expect(computePartnerQuote({ rule: null, listPriceCents: 100 })).toEqual(refused('unknown_tier'));
    expect(computePartnerQuote({ rule: undefined, listPriceCents: 100 })).toEqual(refused('unknown_tier'));
  });
  it('inactive tier, even with numbers filled in', () => {
    expect(computePartnerQuote({ rule: rule({ active: false }), listPriceCents: 100 })).toEqual(refused('inactive'));
  });
  it('active but a number is missing (the state every tier ships in)', () => {
    expect(computePartnerQuote({ rule: rule({ margin_pct: null }), listPriceCents: 100 })).toEqual(refused('not_configured'));
    expect(computePartnerQuote({ rule: rule({ floor_pct_of_list: null }), listPriceCents: 100 })).toEqual(refused('not_configured'));
  });
  it('rejects impossible numbers', () => {
    for (const bad of [
      { margin_pct: 100 }, { margin_pct: -1 }, { margin_pct: Number.NaN },
      { floor_pct_of_list: 0 }, { floor_pct_of_list: 101 },
      { margin_pct: 40, floor_pct_of_list: 61 }, // floor above the margin price
    ]) {
      expect(computePartnerQuote({ rule: rule(bad), listPriceCents: 100 })).toEqual(refused('not_configured'));
    }
  });
  it('rejects bad prices: zero, negative, fractional, NaN, too large, bad requested', () => {
    for (const list of [0, -5, 10.5, Number.NaN, Number.POSITIVE_INFINITY, MAX_LIST_PRICE_CENTS + 1]) {
      expect(computePartnerQuote({ rule: rule(), listPriceCents: list })).toEqual(refused('invalid_input'));
    }
    for (const req of [0, -1, 70.5, Number.NaN]) {
      expect(computePartnerQuote({ rule: rule(), listPriceCents: 10_000, requestedPriceCents: req })).toEqual(refused('invalid_input'));
    }
  });
});

describe('SQL / TS drift guard (static)', () => {
  const sql = readFileSync(resolve(__dirname, '../../supabase/migrations/20290312000200_reseller_discounts.sql'), 'utf8');
  it('SQL uses every refusal reason the TS module can return, and no other', () => {
    const inSql = new Set([...sql.matchAll(/'reason', '([a-z_]+)'/g)].map((m) => m[1]));
    expect([...inSql].sort()).toEqual(['above_list', 'below_floor', 'inactive', 'invalid_input', 'not_configured', 'unknown_tier']);
  });
  it('SQL keeps the same ceiling, rounding and floor constants', () => {
    expect(sql).toContain(`p_list_price_cents > ${MAX_LIST_PRICE_CENTS}`);
    expect(sql).toContain('(p_list_price_cents * (10000 - v_margin_bp) + 5000) / 10000');
    expect(sql).toContain('(p_list_price_cents * v_floor_bp + 9999) / 10000');
  });
  it('ships every tier without numbers and inactive (owner decides)', () => {
    expect(sql).toMatch(/INSERT INTO public\.reseller_discounts \(tier, label\) VALUES/);
    expect(sql).toMatch(/active boolean NOT NULL DEFAULT false/);
  });
});
