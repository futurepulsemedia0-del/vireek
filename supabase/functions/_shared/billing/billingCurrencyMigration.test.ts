import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SUPPORTED_BILLING_CURRENCIES } from './currencyPricing';
import { STORED_INVOICE_LOCALES } from './billingProfile';

const sql = readFileSync(resolve(process.cwd(), 'supabase/migrations/20290315000200_billing_currency_locale.sql'), 'utf8');
const listOf = (column: string): string[] => {
  const m = new RegExp(`${column} IN \\(([^)]*)\\)`).exec(sql);
  if (!m) throw new Error(`${column} list not found`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
};

describe('billing profile migration stays in sync with the code', () => {
  it('billing_currency CHECK lists exactly the supported currencies', () => {
    expect(listOf('billing_currency').sort()).toEqual([...SUPPORTED_BILLING_CURRENCIES].sort());
  });
  it('billing_locale CHECK lists exactly the invoice locales the mapper can produce', () => {
    expect(listOf('billing_locale').sort()).toEqual([...STORED_INVOICE_LOCALES].sort());
  });
});
