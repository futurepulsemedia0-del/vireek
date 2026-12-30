import { describe, expect, it } from 'vitest';
import { shouldForwardForCap, type CapInput } from '../../supabase/functions/_shared/billing/overageCap';

const base: CapInput = {
  maxOverageMinutes: 100, used: 600, included: 400, bonus: 0,
  forwardingNumber: '+1 555 010 0000', callerNumber: '+15550109999', priorityNumbers: [],
};

describe('shouldForwardForCap', () => {
  it('forwards once the cap is reached', () => expect(shouldForwardForCap(base)).toBe(true));
  it('counts top-up minutes first', () => expect(shouldForwardForCap({ ...base, bonus: 150 })).toBe(false));
  it('never applies without a cap or a forwarding number', () => {
    expect(shouldForwardForCap({ ...base, maxOverageMinutes: null })).toBe(false);
    expect(shouldForwardForCap({ ...base, forwardingNumber: null })).toBe(false);
  });
  it('lets priority callers through', () =>
    expect(shouldForwardForCap({ ...base, priorityNumbers: ['+1 (555) 010-9999'] })).toBe(false));
  it('a zero cap does not forward while minutes remain', () =>
    expect(shouldForwardForCap({ ...base, maxOverageMinutes: 0, used: 100 })).toBe(false));
});
