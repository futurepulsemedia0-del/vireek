import { describe, expect, it } from 'vitest';
import {
  allPriceEnvNames,
  chooseBillingCurrency,
  normalizeCurrency,
  parseEnabledCurrencies,
  priceCurrencyMatches,
  priceEnvNameFor,
  type BillingCurrency,
} from './currencyPricing';
import { planIdFromPriceId } from './planCatalog';

const all = (_: BillingCurrency) => true;
const only = (...cs: BillingCurrency[]) => (c: BillingCurrency) => cs.includes(c);

describe('priceEnvNameFor', () => {
  it('keeps the legacy USD names byte-for-byte', () => {
    expect(priceEnvNameFor('STRIPE_PRICE_STARTER', 'monthly', 'usd')).toBe('STRIPE_PRICE_STARTER');
    expect(priceEnvNameFor('STRIPE_PRICE_STARTER', 'annual', 'usd')).toBe('STRIPE_PRICE_STARTER_ANNUAL');
  });
  it('appends the ISO code for other currencies', () => {
    expect(priceEnvNameFor('STRIPE_PRICE_STARTER', 'monthly', 'eur')).toBe('STRIPE_PRICE_STARTER_EUR');
    expect(priceEnvNameFor('STRIPE_PRICE_BUSINESS', 'annual', 'gbp')).toBe('STRIPE_PRICE_BUSINESS_ANNUAL_GBP');
  });
  it('allPriceEnvNames has no duplicates and includes the legacy names', () => {
    const names = allPriceEnvNames('STRIPE_PRICE_STARTER');
    expect(new Set(names).size).toBe(names.length);
    expect(names).toContain('STRIPE_PRICE_STARTER');
    expect(names).toContain('STRIPE_PRICE_STARTER_ANNUAL_TRY');
  });
});

describe('parseEnabledCurrencies', () => {
  it('defaults to USD only', () => {
    expect(parseEnabledCurrencies(undefined)).toEqual(['usd']);
    expect(parseEnabledCurrencies('')).toEqual(['usd']);
  });
  it('is case/space tolerant, drops unknown codes and always keeps USD', () => {
    expect(parseEnabledCurrencies(' EUR, gbp ,xyz,eur')).toEqual(['usd', 'eur', 'gbp']);
  });
  it('normalizeCurrency rejects non-strings and unknown codes', () => {
    expect(normalizeCurrency('EUR')).toBe('eur');
    expect(normalizeCurrency(5)).toBeNull();
    expect(normalizeCurrency('btc')).toBeNull();
  });
});

describe('chooseBillingCurrency', () => {
  const enabled = ['usd', 'eur'] as BillingCurrency[];
  it('no input -> USD (legacy behaviour)', () => {
    expect(chooseBillingCurrency({ enabled: ['usd'], hasPrice: all })).toEqual({ ok: true, currency: 'usd', source: 'default' });
  });
  it('the Stripe customer currency lock wins over everything', () => {
    expect(chooseBillingCurrency({ customerCurrency: 'eur', profile: 'usd', enabled, hasPrice: all })).toEqual({ ok: true, currency: 'eur', source: 'customer_lock' });
  });
  it('a request that contradicts the lock is refused, not silently changed', () => {
    const r = chooseBillingCurrency({ customerCurrency: 'usd', requested: 'eur', enabled, hasPrice: all });
    expect(r).toMatchObject({ ok: false, code: 'currency_locked', lockedTo: 'usd' });
  });
  it('a locked currency without a configured price is an error, never a fallback to USD', () => {
    const r = chooseBillingCurrency({ customerCurrency: 'eur', enabled, hasPrice: only('usd') });
    expect(r).toMatchObject({ ok: false, code: 'currency_unavailable' });
  });
  it('an explicit request must be enabled AND priced', () => {
    expect(chooseBillingCurrency({ requested: 'eur', enabled, hasPrice: all })).toEqual({ ok: true, currency: 'eur', source: 'requested' });
    expect(chooseBillingCurrency({ requested: 'eur', enabled: ['usd'], hasPrice: all })).toMatchObject({ ok: false, code: 'currency_unavailable' });
    expect(chooseBillingCurrency({ requested: 'eur', enabled, hasPrice: only('usd') })).toMatchObject({ ok: false, code: 'currency_unavailable' });
    expect(chooseBillingCurrency({ requested: 'doge', enabled, hasPrice: all })).toMatchObject({ ok: false });
  });
  it('a saved preference that is no longer offered falls back to USD instead of failing', () => {
    expect(chooseBillingCurrency({ profile: 'eur', enabled: ['usd'], hasPrice: all })).toEqual({ ok: true, currency: 'usd', source: 'default' });
    expect(chooseBillingCurrency({ profile: 'eur', enabled, hasPrice: all })).toEqual({ ok: true, currency: 'eur', source: 'profile' });
  });
  it('no USD price configured at all -> not configured', () => {
    expect(chooseBillingCurrency({ enabled: ['usd'], hasPrice: () => false })).toMatchObject({ ok: false, code: 'currency_unavailable' });
  });
});

describe('priceCurrencyMatches', () => {
  it('is case-insensitive and fails closed', () => {
    expect(priceCurrencyMatches('EUR', 'eur')).toBe(true);
    expect(priceCurrencyMatches('usd', 'eur')).toBe(false);
    expect(priceCurrencyMatches(null, 'usd')).toBe(false);
  });
});

describe('planIdFromPriceId knows every currency and period variant', () => {
  const env: Record<string, string> = {
    STRIPE_PRICE_STARTER: 'price_s', STRIPE_PRICE_STARTER_ANNUAL: 'price_s_a', STRIPE_PRICE_STARTER_EUR: 'price_s_eur',
    STRIPE_PRICE_BUSINESS_ANNUAL_GBP: 'price_b_a_gbp',
  };
  const read = (k: string) => env[k];
  it('maps legacy and new price ids back to the plan', () => {
    expect(planIdFromPriceId('price_s', read)).toBe('starter');
    expect(planIdFromPriceId('price_s_a', read)).toBe('starter');
    expect(planIdFromPriceId('price_s_eur', read)).toBe('starter');
    expect(planIdFromPriceId('price_b_a_gbp', read)).toBe('business');
    expect(planIdFromPriceId('price_unknown', read)).toBeNull();
  });
});
