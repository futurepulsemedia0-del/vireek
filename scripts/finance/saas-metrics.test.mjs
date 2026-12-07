// Run: node --experimental-strip-types --no-warnings --test scripts/finance/saas-metrics.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_SAMPLE,
  arrGrowthYoY,
  cacPaybackFromRow,
  grrFromRow,
  magicNumber,
  magicNumberFromInput,
  nrrFromRow,
  parseInputRow,
  ruleOf40,
  ruleOf40FromInput,
} from '../../src/lib/growth/saasMetrics.ts';

const R40 = { arrCents: 150_000, arrYearAgoCents: 100_000, profitMargin: -0.1, isPartial: false };
const MAGIC = { arrEndCents: 1_300_000, arrPriorQuarterEndCents: 1_000_000, priorQuarterSpendCents: 400_000, priorQuarterSpendMonths: 3, isPartial: false };

/* ---------- ARR growth ---------- */

test('arrGrowthYoY: 100k -> 150k is +50%', () => {
  const g = arrGrowthYoY(150_000, 100_000);
  assert.equal(g.value, 0.5);
  assert.equal(g.status, 'ok');
  assert.equal(g.label, 'measured');
});

test('arrGrowthYoY: shrinking ARR gives a real negative value, not insufficient', () => {
  assert.equal(arrGrowthYoY(80_000, 100_000).value, -0.2);
});

test('arrGrowthYoY: no year-ago ARR is insufficient with the right reason, never infinity', () => {
  assert.deepEqual([arrGrowthYoY(100, null).value, arrGrowthYoY(100, null).reason], [null, 'history_too_short']);
  assert.deepEqual([arrGrowthYoY(100, 0).value, arrGrowthYoY(100, 0).reason], [null, 'no_prior_arr']);
  assert.deepEqual([arrGrowthYoY(null, 100).value, arrGrowthYoY(null, 100).reason], [null, 'no_history']);
  assert.equal(arrGrowthYoY(Number.NaN, 100).value, null);
  assert.equal(arrGrowthYoY(-5, 100).value, null);
});

/* ---------- Rule of 40 ---------- */

test('ruleOf40: growth 50% + margin -10% = 40%', () => {
  const r = ruleOf40(R40);
  assert.equal(r.value, 0.4);
  assert.equal(r.status, 'ok');
  assert.equal(r.label, 'estimated');
  assert.equal(r.growth.value, 0.5);
  assert.equal(r.profitMargin, -0.1);
});

test('ruleOf40: missing profit margin is insufficient and is NOT replaced by growth alone', () => {
  const r = ruleOf40({ ...R40, profitMargin: null });
  assert.equal(r.value, null);
  assert.equal(r.reason, 'no_profit_margin');
  assert.equal(r.growth.value, 0.5, 'growth stays visible as a component');
});

test('ruleOf40: a measured margin of exactly 0 counts', () => {
  assert.equal(ruleOf40({ ...R40, profitMargin: 0 }).value, 0.5);
});

test('ruleOf40: implausible margin is rejected, not summed', () => {
  assert.equal(ruleOf40({ ...R40, profitMargin: 5 }).reason, 'invalid_profit_margin');
  assert.equal(ruleOf40({ ...R40, profitMargin: -11 }).reason, 'invalid_profit_margin');
  assert.equal(ruleOf40({ ...R40, profitMargin: Number.NaN }).reason, 'no_profit_margin');
});

test('ruleOf40: growth reason propagates (history too short / no prior ARR)', () => {
  assert.equal(ruleOf40({ ...R40, arrYearAgoCents: null }).reason, 'history_too_short');
  assert.equal(ruleOf40({ ...R40, arrYearAgoCents: 0 }).reason, 'no_prior_arr');
});

test('ruleOf40: a month in progress is insufficient', () => {
  const r = ruleOf40({ ...R40, isPartial: true });
  assert.equal(r.value, null);
  assert.equal(r.reason, 'partial_month');
});

/* ---------- Magic Number ---------- */

test('magicNumber: net new ARR 300k over prior-quarter spend 400k = 0.75', () => {
  const m = magicNumber(MAGIC);
  assert.equal(m.value, 0.75);
  assert.equal(m.netNewArrCents, 300_000);
  assert.equal(m.label, 'measured');
  assert.equal(m.status, 'ok');
});

test('magicNumber: negative net new ARR is a real negative result', () => {
  const m = magicNumber({ ...MAGIC, arrEndCents: 900_000 });
  assert.equal(m.value, -0.25);
  assert.equal(m.status, 'ok');
});

test('magicNumber: missing or incomplete spend is never treated as zero spend', () => {
  assert.equal(magicNumber({ ...MAGIC, priorQuarterSpendCents: null, priorQuarterSpendMonths: 0 }).reason, 'no_spend_recorded');
  assert.equal(magicNumber({ ...MAGIC, priorQuarterSpendMonths: 2 }).reason, 'incomplete_spend_quarter');
  assert.equal(magicNumber({ ...MAGIC, priorQuarterSpendMonths: 1 }).value, null);
});

test('magicNumber: a recorded spend of 0 is a measured zero, but the ratio is undefined', () => {
  const m = magicNumber({ ...MAGIC, priorQuarterSpendCents: 0 });
  assert.equal(m.value, null);
  assert.equal(m.reason, 'zero_spend');
});

test('magicNumber: history too short and partial month', () => {
  assert.equal(magicNumber({ ...MAGIC, arrPriorQuarterEndCents: null }).reason, 'history_too_short');
  assert.equal(magicNumber({ ...MAGIC, arrEndCents: null }).reason, 'no_history');
  assert.equal(magicNumber({ ...MAGIC, isPartial: true }).reason, 'partial_month');
});

test('magicNumber: negative spend is rejected as corrupt input', () => {
  assert.equal(magicNumber({ ...MAGIC, priorQuarterSpendCents: -1 }).value, null);
});

/* ---------- Row mappers: NRR / GRR / CAC payback ---------- */

const RET = { nrr_bp: 11_000, grr_bp: 9_200, cohort_accounts: 120, availability: 'ok', is_partial: false };

test('nrrFromRow / grrFromRow: basis points become fractions', () => {
  assert.equal(nrrFromRow(RET).value, 1.1);
  assert.equal(grrFromRow(RET).value, 0.92);
  assert.equal(nrrFromRow(RET).n, 120);
});

test('retention: cohorts under the minimum sample are flagged low_sample, value kept', () => {
  const m = nrrFromRow({ ...RET, cohort_accounts: MIN_SAMPLE - 1 });
  assert.equal(m.status, 'low_sample');
  assert.equal(m.value, 1.1);
});

test('retention: unavailable rows map their availability to a reason and carry no value', () => {
  const a = nrrFromRow({ ...RET, nrr_bp: null, availability: 'not_available_history_too_short' });
  assert.deepEqual([a.value, a.status, a.reason], [null, 'insufficient', 'history_too_short']);
  assert.equal(grrFromRow({ ...RET, grr_bp: null, availability: 'not_available_no_cohort', cohort_accounts: 0 }).reason, 'no_cohort');
  assert.equal(nrrFromRow({ ...RET, nrr_bp: null, availability: 'something_new' }).reason, 'missing_inputs');
  assert.equal(nrrFromRow({ ...RET, nrr_bp: null }).value, null, 'availability ok but null value is still insufficient');
});

test('retention: month in progress is insufficient', () => {
  assert.equal(nrrFromRow({ ...RET, is_partial: true }).reason, 'partial_month');
});

const CAC = { cac_cents: 50_000, payback_months: 8.5, new_logos: 40, availability: 'ok', is_partial: false };

test('cacPaybackFromRow: measured value passes through, labelled estimated', () => {
  const m = cacPaybackFromRow(CAC);
  assert.equal(m.value, 8.5);
  assert.equal(m.label, 'estimated');
  assert.equal(m.status, 'ok');
});

test('cacPaybackFromRow: every missing input has its own reason', () => {
  const cases = [
    ['not_available_no_spend', 'no_spend_recorded'],
    ['not_available_no_new_logos', 'no_new_customers'],
    ['not_available_no_new_mrr', 'no_new_mrr'],
    ['not_available_no_gross_margin', 'no_gross_margin'],
  ];
  for (const [availability, reason] of cases) {
    const m = cacPaybackFromRow({ ...CAC, payback_months: null, availability });
    assert.deepEqual([m.value, m.reason], [null, reason]);
  }
});

test('cacPaybackFromRow: low sample and partial month', () => {
  assert.equal(cacPaybackFromRow({ ...CAC, new_logos: 5 }).status, 'low_sample');
  assert.equal(cacPaybackFromRow({ ...CAC, is_partial: true }).reason, 'partial_month');
});

/* ---------- RPC payload parsing ---------- */

const RAW = {
  month: '2029-12-01',
  currency: 'usd',
  arr_cents: '150000',
  arr_year_ago_cents: 100000,
  arr_prior_quarter_cents: 120000,
  prior_quarter_spend_cents: 60000,
  prior_quarter_spend_months: 3,
  profit_margin_bp: -1000,
  profit_margin_basis: 'ebitda',
  is_partial: false,
};

test('parseInputRow: strings from bigint columns are accepted; result feeds both metrics', () => {
  const row = parseInputRow(RAW);
  assert.ok(row);
  assert.equal(row.arrCents, 150000);
  assert.equal(ruleOf40FromInput(row).value, 0.4);
  assert.equal(magicNumberFromInput(row).value, 0.5);
});

test('parseInputRow: malformed values become null / 0 months, never a fake number', () => {
  const row = parseInputRow({ ...RAW, arr_cents: 'abc', prior_quarter_spend_months: 7, profit_margin_bp: '', prior_quarter_spend_cents: null });
  assert.ok(row);
  assert.equal(row.arrCents, null);
  assert.equal(row.priorQuarterSpendMonths, 0);
  assert.equal(row.profitMarginBp, null);
  assert.equal(row.priorQuarterSpendCents, null);
  assert.equal(ruleOf40FromInput(row).value, null);
  assert.equal(magicNumberFromInput(row).value, null);
});

test('parseInputRow: non-objects and rows without month/currency are dropped', () => {
  for (const bad of [null, undefined, 3, 'x', [], {}, { month: 1, currency: 'usd' }, { month: '2029-01-01' }]) assert.equal(parseInputRow(bad), null);
});
