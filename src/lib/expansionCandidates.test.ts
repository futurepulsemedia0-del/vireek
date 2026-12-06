import { describe, expect, it } from 'vitest';
import { parseExpansionOverview, parseThresholdPct } from './expansionCandidates';
import { expansionFailureFromError } from './expansionCandidatesApi';

describe('parseThresholdPct', () => {
  it('accepts whole percents in 50..200', () => {
    expect(parseThresholdPct(' 80 ')).toBe(80);
    expect(parseThresholdPct('50')).toBe(50);
    expect(parseThresholdPct('200')).toBe(200);
  });
  it('rejects empty, fractional, negative and out-of-range input', () => {
    for (const bad of ['', ' ', '49', '201', '80.5', '-80', 'abc', '1e2', '1000']) expect(parseThresholdPct(bad)).toBeNull();
  });
});

describe('parseExpansionOverview', () => {
  it('returns safe empty defaults for garbage input', () => {
    for (const raw of [null, undefined, 'x', 42, [], {}]) {
      const o = parseExpansionOverview(raw);
      expect(o.candidates).toEqual([]);
      expect(o.scanned).toBe(0);
      expect(o.thresholdPct).toBe(80);
    }
  });
  it('parses candidates, coerces numeric strings and drops bad rows and unknown dimensions', () => {
    const o = parseExpansionOverview({
      generated_at: '2029-03-15T00:00:00Z', threshold_pct: 80, scanned: '12', matched: 2,
      candidates: [
        { account_id: 'a1', company_name: 'Acme', tier: 'professional', signup_at: '2029-01-01T00:00:00Z', top_pct: 120, calls_30d: '40',
          dimensions: [{ key: 'seats', used: 6, limit: 5, pct: 120 }, { key: 'bogus', used: 1, limit: 1, pct: 100 }] },
        { company_name: 'no id' },
        { account_id: 'a2', company_name: '', top_pct: 'x', dimensions: 'nope' },
      ],
    });
    expect(o.scanned).toBe(12);
    expect(o.candidates).toHaveLength(2);
    expect(o.candidates[0]).toMatchObject({ accountId: 'a1', companyName: 'Acme', calls30d: 40, topPct: 120 });
    expect(o.candidates[0].dimensions).toEqual([{ key: 'seats', used: 6, limit: 5, pct: 120 }]);
    expect(o.candidates[1]).toMatchObject({ accountId: 'a2', companyName: null, topPct: 0, dimensions: [] });
  });
});

describe('expansionFailureFromError', () => {
  it('maps database errors', () => {
    expect(expansionFailureFromError({ code: '42501' })).toBe('forbidden');
    expect(expansionFailureFromError({ message: 'forbidden' })).toBe('forbidden');
    expect(expansionFailureFromError({ code: '22023' })).toBe('invalid');
    expect(expansionFailureFromError({ message: 'invalid_threshold' })).toBe('invalid');
    expect(expansionFailureFromError({ message: 'boom' })).toBe('error');
    expect(expansionFailureFromError(null)).toBe('error');
  });
});
