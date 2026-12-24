// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BILLING_SUBPATHS, billingTarget } from './billingRoutes';

describe('billingTarget', () => {
  it('lists exactly the billing routes of the app', () => {
    const app = readFileSync('src/App.tsx', 'utf8');
    const routes = [...app.matchAll(/path="\/dashboard\/billing((?:\/[^"]*)?)"/g)].map((m) => m[1]);
    expect([...BILLING_SUBPATHS].sort()).toEqual(routes.sort());
  });

  it('accepts short and full paths and nothing else', () => {
    expect(billingTarget('/')).toBe('/dashboard/billing');
    expect(billingTarget('/plans/')).toBe('/dashboard/billing/plans');
    expect(billingTarget('/dashboard/billing/invoices')).toBe('/dashboard/billing/invoices');
    for (const path of ['/dashboard', '/dashboard/billing-x', '/plans/x', '/Plans', '//evil.example']) {
      expect(billingTarget(path), path).toBeNull();
    }
  });
});
