import { describe, expect, it } from 'vitest';
import type { BridgeRaw } from '@/lib/growth/growthMetrics';
import {
  NOT_AVAILABLE, TO_WRITE, buildDraft, cleanText, emptyNarrative, formatMinor, isClosedMonth, periodFromMonth,
  placeholdersLeft, previousClosedMonth,
} from '@/lib/investorUpdate';

const bridge = (o: Partial<BridgeRaw> = {}): BridgeRaw => ({
  currency: 'usd',
  opening_mrr_cents: 100_000,
  closing_mrr_cents: 110_000,
  movements: { new: { cents: 20_000, n: 4 }, churn: { cents: 10_000, n: 2 } },
  cohort_n: 200, cohort_opening_cents: 100_000, cohort_closing_cents: 95_000, cohort_retained_floor_cents: 90_000, cohort_churned_n: 20,
  ...o,
});
const P = periodFromMonth('2027-02')!;
const draft = (bridges: BridgeRaw[], narrative = emptyNarrative()) => buildDraft({ period: P, bridges, narrative, generatedAt: new Date('2027-03-02T10:00:00Z') });

describe('periodFromMonth', () => {
  it('computes UTC bounds incl. leap years', () => {
    expect(periodFromMonth('2028-02')).toMatchObject({ from: '2028-02-01', to: '2028-02-29' });
    expect(periodFromMonth('2027-12')).toMatchObject({ from: '2027-12-01', to: '2027-12-31', label: 'December 2027' });
  });
  it.each(['', '2027-13', '2027-00', '27-02', '2027-2', '2027-02-01'])('rejects %s', (s) => expect(periodFromMonth(s)).toBeNull());
});

describe('closed month', () => {
  it('open month is not reportable, finished month is', () => {
    expect(isClosedMonth('2027-03', new Date('2027-03-15T00:00:00Z'))).toBe(false);
    expect(isClosedMonth('2027-02', new Date('2027-03-01T00:00:00Z'))).toBe(true);
    expect(isClosedMonth('2027-02', new Date('2027-02-28T23:59:59Z'))).toBe(false);
    expect(isClosedMonth('bad', new Date())).toBe(false);
  });
  it('previousClosedMonth crosses a year boundary', () => {
    expect(previousClosedMonth(new Date('2027-01-10T00:00:00Z'))).toBe('2026-12');
  });
});

describe('formatMinor', () => {
  it('uses the ISO exponent, never guesses', () => {
    expect(formatMinor(123_450, 'usd')).toBe('USD 1,234.50');
    expect(formatMinor(5_000, 'jpy')).toBe('JPY 5,000');
    expect(formatMinor(1, 'zz9')).toBe(NOT_AVAILABLE);
    expect(formatMinor(Number.NaN, 'usd')).toBe(NOT_AVAILABLE);
  });
});

describe('buildDraft', () => {
  it('computes only from the bridge and reconciles', () => {
    const d = draft([bridge()]);
    expect(d.reconciliationFailed).toBe(false);
    expect(d.markdown).toContain('| Closing MRR | USD 1,100.00 |');
    expect(d.markdown).toContain('| ARR (closing MRR × 12, run-rate) | USD 13,200.00 |');
    expect(d.markdown).toContain('| Net revenue retention (opening cohort, this period, not annualised) | 95.0% |');
    expect(d.markdown).toContain('| Gross revenue retention (same basis) | 90.0% |');
    expect(d.markdown).toContain('| Logo churn (same basis) | 10.0% |');
  });
  it('flags a broken bridge', () => {
    const d = draft([bridge({ closing_mrr_cents: 111_000 })]);
    expect(d.reconciliationFailed).toBe(true);
    expect(d.markdown).toContain('RECONCILIATION FAILED');
  });
  it('shows "not available", not 0%, with an empty opening cohort', () => {
    const d = draft([bridge({ opening_mrr_cents: 0, closing_mrr_cents: 20_000, movements: { new: { cents: 20_000, n: 4 } }, cohort_n: 0, cohort_opening_cents: 0, cohort_closing_cents: 0, cohort_retained_floor_cents: 0, cohort_churned_n: 0 })]);
    expect(d.markdown).toMatch(/Net revenue retention[^|]*\| not available \(no opening cohort\)/);
    expect(d.markdown).not.toMatch(/retention[^|]*\| 0\.0%/);
    expect(d.notAvailableCount).toBeGreaterThanOrEqual(3);
  });
  it('labels a small cohort instead of hiding it', () => {
    const d = draft([bridge({ cohort_n: 3, cohort_churned_n: 1 })]);
    expect(d.markdown).toContain('low sample, n=3');
  });
  it('never merges currencies', () => {
    const d = draft([bridge(), bridge({ currency: 'eur' })]);
    expect(d.markdown).toContain('### USD');
    expect(d.markdown).toContain('### EUR');
    expect(d.currencies).toHaveLength(2);
  });
  it('empty ledger result is "not available", not zero revenue', () => {
    const d = draft([]);
    expect(d.markdown).toContain(`returned no currencies for this period: ${NOT_AVAILABLE}`);
    expect(d.notAvailableCount).toBe(1);
  });
  it('leaves hand-written sections as placeholders and never writes commentary', () => {
    const d = draft([bridge()]);
    expect(placeholdersLeft(d.markdown)).toBe(5);
    expect(d.markdown).not.toMatch(/grew|strong|record|on track|forecast/i);
  });
  it('inserts typed text verbatim and strips control characters', () => {
    const d = draft([bridge()], { ...emptyNarrative(), headline: 'Steady month\u0000', asks: 'Intro to a payments lawyer' });
    expect(d.markdown).toContain('Steady month\n');
    expect(d.markdown).not.toContain('\u0000');
    expect(d.markdown).toContain('Intro to a payments lawyer');
    expect(placeholdersLeft(d.markdown)).toBe(3);
  });
  it('always carries the counsel placeholder and the DRAFT label', () => {
    const d = draft([bridge()]);
    expect(d.markdown).toContain('TODO(counsel)');
    expect(d.markdown).toContain('DRAFT: not sent');
    expect(d.markdown).toContain(TO_WRITE);
  });
  it('caps text length', () => {
    expect(cleanText('a'.repeat(9000)).length).toBe(4000);
  });
});
