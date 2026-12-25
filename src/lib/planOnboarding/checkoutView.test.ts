import { describe, expect, it } from 'vitest';
import { CHECKOUT_PLANS, formatFirstChargeDate } from './checkoutView';

describe('checkout view', () => {
  it('offers exactly the self-serve paid plans', () => {
    expect(CHECKOUT_PLANS.map((p) => p.id)).toEqual(['starter', 'professional', 'business']);
  });
  it('adds calendar days across a year boundary', () => {
    expect(formatFirstChargeDate(new Date(2026, 11, 24, 23, 59), 14)).toBe('January 7, 2027');
  });
  it('handles a leap day', () => {
    expect(formatFirstChargeDate(new Date(2028, 1, 15), 14)).toBe('February 29, 2028');
  });
});
