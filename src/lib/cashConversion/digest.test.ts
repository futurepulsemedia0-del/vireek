import { describe, expect, it } from 'vitest';
import { renderDigest, weeklyDigestKey as denoKey, type DigestPayload } from '../../../supabase/functions/_shared/cash-conversion/digest';
import { weeklyDigestKey } from './formulas';

const P: DigestPayload = {
  as_of: '2026-11-23T12:00:00Z', timezone: 'Europe/Berlin', open_count: 4, open_balance_cents: 220000, cash_at_risk_cents: 120000,
  dso_days: 79.2, open_without_due_date: 2,
  actions: [
    { invoice_number: '0D', customer_name: '<script>alert(1)</script> & Co', balance_cents: 10000, age_days: 145, action: 'draft_demand_letter_for_review', reason_code: 'age_90_plus' },
    { invoice_number: '0C', customer_name: 'Acme', balance_cents: 80000, age_days: 83, action: 'escalate', reason_code: 'age_60_plus' },
    { invoice_number: '0B', customer_name: 'Beta', balance_cents: 30000, age_days: 34, action: 'request_approval', reason_code: 'x' },
    { invoice_number: '0A', customer_name: 'Fourth', balance_cents: 1, age_days: 1, action: 'escalate', reason_code: 'y' },
  ],
};

describe('digest key parity with the app formula', () => {
  it('matches for several dates and zones', () => {
    for (const d of ['2026-11-23T08:00:00Z', '2026-11-29T23:30:00Z', '2027-01-01T08:00:00Z', '2026-12-28T00:30:00Z']) {
      expect(denoKey('t', 'A@X.com', d, 'Europe/Berlin')).toBe(weeklyDigestKey('t', 'A@X.com', d, 'Europe/Berlin'));
    }
  });
});

describe('renderDigest', () => {
  it('shows numbers, only three actions, and the read-only footer (en)', () => {
    const r = renderDigest(P, 'en', 'https://x.test/u?t=1');
    expect(r.subject).toContain('$1,200.00');
    expect(r.text).toContain('79.2');
    expect(r.text.match(/^\d\. /gm)).toHaveLength(3);
    expect(r.text).toContain('Nothing is sent until you approve it');
    expect(r.text).toContain('read-only');
    expect(r.html).toContain('https://x.test/u?t=1');
  });
  it('escapes customer-controlled text in HTML', () => {
    const r = renderDigest(P, 'en', 'https://x.test/u');
    expect(r.html).not.toContain('<script>');
    expect(r.html).toContain('&lt;script&gt;');
  });
  it('persian is RTL with Persian digits', () => {
    const r = renderDigest(P, 'fa', 'https://x.test/u');
    expect(r.html).toContain('dir="rtl"');
    expect(r.text).toContain('۴');
    expect(r.text).toContain('نامه‌ی مطالبه');
  });
  it('refuses a non-https unsubscribe url and handles no data', () => {
    const r = renderDigest({ ...P, dso_days: null, actions: [], open_without_due_date: 0 }, 'en', 'javascript:alert(1)');
    expect(r.html).not.toContain('javascript:');
    expect(r.text).toContain('Not enough recent invoices');
    expect(r.text).toContain('No invoice needs action');
  });
});
