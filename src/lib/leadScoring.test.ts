import { describe, expect, it } from 'vitest';

import {
  DEFAULT_CONFIG,
  FACTOR_KEYS,
  auc,
  backtest,
  classifyTrade,
  configHash,
  normalizeConfig,
  normalizePostal,
  scoreLead,
  type BacktestSample,
  type LeadInput,
} from '../../supabase/functions/_shared/lead-scoring/engine';

const NOW = new Date('2027-05-01T12:00:00Z');
const base = (over: Partial<LeadInput> = {}): LeadInput => ({
  createdAt: '2027-05-01T10:00:00Z',
  source: 'referral',
  serviceText: 'AC not cooling',
  postalCode: '78701',
  firstResponseAt: '2027-05-01T10:03:00Z',
  jobValueCents: 255_000,
  priorJobs: 1,
  serviceZips: new Set(['78701']),
  ...over,
});

describe('scoreLead (hand-checked)', () => {
  it('matches the arithmetic: 18 + 20 + 7.5 + 10 + 15 + 7 = 77.5 -> 78, hot', () => {
    const r = scoreLead(base(), DEFAULT_CONFIG, NOW);
    expect(r.score).toBe(78);
    expect(r.grade).toBe('hot');
    const pts = Object.fromEntries(r.reasons.map((x) => [x.factor, x.points]));
    expect(pts.source).toBe(18);
    expect(pts.response_time).toBe(20);
    expect(pts.trade).toBe(7.5);
    expect(pts.job_value).toBe(10);
    expect(pts.location_fit).toBe(15);
    expect(pts.repeat_customer).toBe(7);
  });

  it('returns a reason for every active factor and points never exceed maxPoints', () => {
    const r = scoreLead(base(), DEFAULT_CONFIG, NOW);
    expect(r.reasons).toHaveLength(6);
    for (const x of r.reasons) expect(x.points).toBeLessThanOrEqual(x.maxPoints);
    expect(r.reasons.map((x) => x.maxPoints).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 0);
  });

  it('is deterministic', () => {
    expect(scoreLead(base(), DEFAULT_CONFIG, NOW)).toEqual(scoreLead(base(), DEFAULT_CONFIG, NOW));
  });

  it('worst case is cold and low; unknowns are neutral and labelled', () => {
    const worst = scoreLead(base({ source: 'other', firstResponseAt: null, createdAt: '2027-04-28T00:00:00Z', postalCode: '99999', jobValueCents: 0, priorJobs: null }), DEFAULT_CONFIG, NOW);
    expect(worst.grade).toBe('cold');
    const unknown = scoreLead(base({ source: null, postalCode: null, jobValueCents: null, serviceText: null }), DEFAULT_CONFIG, NOW);
    for (const f of ['source', 'trade', 'job_value', 'location_fit']) {
      const row = unknown.reasons.find((x) => x.factor === f)!;
      expect(row.known).toBe(false);
      expect(row.fit).toBe(0.5);
    }
  });

  it('response time: fast beats slow; fresh unanswered is neutral, old unanswered is bad', () => {
    const fit = (o: Partial<LeadInput>) => scoreLead(base(o), DEFAULT_CONFIG, NOW).reasons.find((x) => x.factor === 'response_time')!;
    expect(fit({ firstResponseAt: '2027-05-01T10:04:00Z' }).fit).toBe(1);
    expect(fit({ firstResponseAt: '2027-05-01T10:20:00Z' }).fit).toBe(0.8);
    expect(fit({ firstResponseAt: '2027-05-03T10:00:00Z' }).fit).toBe(0.05);
    expect(fit({ firstResponseAt: null, createdAt: '2027-05-01T11:30:00Z' }).known).toBe(false);
    expect(fit({ firstResponseAt: null, createdAt: '2027-05-01T08:00:00Z' }).fit).toBe(0.05);
    expect(fit({ firstResponseAt: '2027-05-01T09:00:00Z' }).known).toBe(false); // response before creation = bad timestamps
  });

  it('location: in / out / unknown', () => {
    const loc = (o: Partial<LeadInput>) => scoreLead(base(o), DEFAULT_CONFIG, NOW).reasons.find((x) => x.factor === 'location_fit')!;
    expect(loc({}).fit).toBe(1);
    expect(loc({ postalCode: '78701-1234' }).fit).toBe(1);
    expect(loc({ postalCode: '10001' }).fit).toBe(0);
    expect(loc({ serviceZips: new Set() }).known).toBe(false);
  });

  it('repeat customer steps 0 / 1 / 2+', () => {
    const f = (p: number | null) => scoreLead(base({ priorJobs: p }), DEFAULT_CONFIG, NOW).reasons.find((x) => x.factor === 'repeat_customer')!.fit;
    expect([f(null), f(0), f(1), f(2), f(9)]).toEqual([0, 0, 0.7, 1, 1]);
  });

  it('weight 0 removes a factor and weights renormalise to 100', () => {
    const cfg = normalizeConfig({ weights: { source: 0, response_time: 0, trade: 0, job_value: 0, location_fit: 0, repeat_customer: 10 } });
    const r = scoreLead(base({ priorJobs: 2 }), cfg, NOW);
    expect(r.reasons).toHaveLength(1);
    expect(r.score).toBe(100);
  });
});

describe('helpers', () => {
  it('normalizePostal / classifyTrade', () => {
    expect(normalizePostal('78701-1234')).toBe('78701');
    expect(normalizePostal('k1a 0b1')).toBe('K1A0B1');
    expect(normalizePostal('<script>')).toBeNull();
    expect(classifyTrade('Water heater leaking', DEFAULT_CONFIG)).toBe('plumbing');
    expect(classifyTrade('Furnace out', DEFAULT_CONFIG)).toBe('hvac');
    expect(classifyTrade('Roof repair', DEFAULT_CONFIG)).toBe('other');
  });
});

describe('normalizeConfig (untrusted input)', () => {
  it('ignores garbage and falls back to defaults', () => {
    expect(normalizeConfig(null)).toEqual(DEFAULT_CONFIG);
    const c = normalizeConfig({ weights: { source: -5, trade: 'x', job_value: 500 }, gradeCuts: { hot: 10, warm: 50 }, sourceFit: { Referral: 2, Angi: 0.2 }, unknownFit: 7 });
    expect(c.weights.source).toBe(DEFAULT_CONFIG.weights.source);
    expect(c.weights.trade).toBe(DEFAULT_CONFIG.weights.trade);
    expect(c.weights.job_value).toBe(DEFAULT_CONFIG.weights.job_value);
    expect(c.gradeCuts).toEqual(DEFAULT_CONFIG.gradeCuts);
    expect(c.sourceFit.referral).toBe(0.9);
    expect(c.sourceFit.angi).toBe(0.2);
    expect(c.unknownFit).toBe(0.5);
  });
  it('all-zero weights revert to defaults; inverted job-value range reverts', () => {
    const z = normalizeConfig({ weights: Object.fromEntries(FACTOR_KEYS.map((k) => [k, 0])), jobValue: { lowCents: 5, highCents: 1 } });
    expect(z.weights).toEqual(DEFAULT_CONFIG.weights);
    expect(z.jobValue).toEqual(DEFAULT_CONFIG.jobValue);
  });
  it('configHash is stable and order-independent but changes with content', () => {
    const a = normalizeConfig({ weights: { source: 30 } });
    expect(configHash(a)).toBe(configHash(normalizeConfig({ weights: { source: 30 } })));
    expect(configHash(a)).not.toBe(configHash(DEFAULT_CONFIG));
  });
});

describe('auc (hand-checked)', () => {
  it('perfect, tie, and mixed', () => {
    expect(auc([10, 20, 30, 40], [false, false, true, true])).toBe(1);
    expect(auc([5, 5], [true, false])).toBe(0.5);
    expect(auc([1, 2, 3, 4], [true, false, true, false])).toBe(0.25);
    expect(auc([1, 2], [true, true])).toBeNull();
  });
});

describe('backtest (SYNTHETIC data — proves the maths, says nothing about real performance)', () => {
  const mk = (i: number, good: boolean): BacktestSample => ({
    lead: base({ source: good ? 'referral' : 'other', priorJobs: good ? 2 : 0, firstResponseAt: good ? '2027-05-01T10:02:00Z' : '2027-05-02T10:00:00Z' }),
    won: good && i % 5 !== 0,
  });
  const samples = Array.from({ length: 60 }, (_, i) => mk(i, i % 2 === 0));

  it('ranks a separable set well, is deterministic, and reports sections', () => {
    const a = backtest(samples, DEFAULT_CONFIG, NOW);
    const b = backtest(samples, DEFAULT_CONFIG, NOW);
    expect(a).toEqual(b);
    expect(a.n).toBe(60);
    expect(a.wins).toBe(24);
    expect(a.auc).toBeGreaterThan(0.8);
    expect(a.aucCI![0]).toBeLessThanOrEqual(a.auc!);
    expect(a.aucCI![1]).toBeGreaterThanOrEqual(a.auc!);
    expect(a.byGrade.hot.n + a.byGrade.warm.n + a.byGrade.cold.n).toBe(60);
    expect(a.ablation).toHaveLength(6);
    expect(a.reliable).toBe(true);
  });

  it('warns instead of overclaiming on small samples', () => {
    const r = backtest(samples.slice(0, 8), DEFAULT_CONFIG, NOW);
    expect(r.reliable).toBe(false);
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it('handles empty input', () => {
    const r = backtest([], DEFAULT_CONFIG, NOW);
    expect(r.auc).toBeNull();
    expect(r.baseRate).toBeNull();
  });
});
