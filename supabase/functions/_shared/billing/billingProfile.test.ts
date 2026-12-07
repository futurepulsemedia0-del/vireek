import { describe, expect, it } from 'vitest';
import { baseLanguage, checkTaxIdInput, checkoutLocaleFor, invoiceLocaleFor, isStoredInvoiceLocale, toTaxIdView } from './billingProfile';

describe('languages', () => {
  it('normalises app / browser language tags', () => {
    expect(baseLanguage('de-AT')).toBe('de');
    expect(baseLanguage('FR_ca')).toBe('fr');
    expect(baseLanguage('')).toBeNull();
    expect(baseLanguage(7)).toBeNull();
  });
  it('maps supported languages and never guesses for unsupported ones', () => {
    expect(checkoutLocaleFor('de')).toBe('de');
    expect(checkoutLocaleFor('fa')).toBe('auto');
    expect(invoiceLocaleFor('zh-CN')).toBe('zh-Hans-CN');
    expect(invoiceLocaleFor('ar')).toBeNull();
    expect(invoiceLocaleFor(undefined)).toBeNull();
  });
  it('only stores locales the mapper can produce', () => {
    expect(isStoredInvoiceLocale('en-US')).toBe(true);
    expect(isStoredInvoiceLocale('xx-YY')).toBe(false);
  });
});

describe('checkTaxIdInput', () => {
  it('accepts a listed type and normalises the value', () => {
    expect(checkTaxIdInput('eu_vat', ' de 123 456 789 ')).toEqual({ ok: true, type: 'eu_vat', value: 'DE123456789' });
    expect(checkTaxIdInput('us_ein', '12-3456789')).toEqual({ ok: true, type: 'us_ein', value: '12-3456789' });
  });
  it('rejects unknown types, non-strings, bad lengths and markup', () => {
    expect(checkTaxIdInput('made_up', 'DE123456789').ok).toBe(false);
    expect(checkTaxIdInput('eu_vat', 42).ok).toBe(false);
    expect(checkTaxIdInput('eu_vat', 'DE1').ok).toBe(false);
    expect(checkTaxIdInput('eu_vat', 'A'.repeat(33)).ok).toBe(false);
    expect(checkTaxIdInput('eu_vat', '<script>alert(1)</script>').ok).toBe(false);
  });
});

describe('toTaxIdView', () => {
  it('maps a Stripe tax id and defaults the status', () => {
    expect(toTaxIdView({ id: 'txi_1', type: 'eu_vat', value: 'DE1', verification: { status: 'verified' } })).toEqual({ id: 'txi_1', type: 'eu_vat', value: 'DE1', status: 'verified' });
    expect(toTaxIdView({ id: 'txi_2', type: 'eu_vat', value: 'DE2' })?.status).toBe('unavailable');
    expect(toTaxIdView(null)).toBeNull();
    expect(toTaxIdView({ id: 1 })).toBeNull();
  });
});
