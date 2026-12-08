import { describe, it, expect } from 'vitest';
import { PRICE_BOOK_HISTORY, currentSnapshot, formatChangeValue, recordStatus } from './priceBookView';
import { canonicalJson, type PriceBookSnapshot } from '../../supabase/functions/_shared/billing/priceBookSnapshot';

describe('price book view helpers', () => {
  it('the live catalog is recorded in the latest ledger version', () => {
    const s = recordStatus(PRICE_BOOK_HISTORY.versions, currentSnapshot());
    expect(s.inSync).toBe(true);
    expect(s.changes).toEqual([]);
    expect(s.noticeReview).toBe(false);
  });
  it('reports an unrecorded change and asks for notice review on a price increase', () => {
    const cur = JSON.parse(canonicalJson(currentSnapshot())) as PriceBookSnapshot;
    cur.plans[0]!.monthlyCents += 500;
    const s = recordStatus(PRICE_BOOK_HISTORY.versions, cur);
    expect(s.inSync).toBe(false);
    expect(s.changes).toHaveLength(1);
    expect(s.noticeReview).toBe(true);
  });
  it('with no history everything is "added"', () => {
    const s = recordStatus([], currentSnapshot());
    expect(s.inSync).toBe(false);
    expect(s.latestVersion).toBeNull();
  });
  it('formats money, overage and booleans', () => {
    expect(formatChangeValue('plans.starter.monthlyCents', 9900)).toBe('$99');
    expect(formatChangeValue('plans.starter.annualCents', 12345)).toBe('$123.45');
    expect(formatChangeValue('plans.starter.overageCentsPerMin', 25)).toBe('25¢/min');
    expect(formatChangeValue('trial.cardRequired', true)).toBe('yes');
    expect(formatChangeValue('plans.business.seats', null)).toBe('—');
  });
});
