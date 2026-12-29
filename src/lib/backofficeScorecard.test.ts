import { describe, expect, it, vi } from 'vitest';
import { scoreChecks, type Status } from './backofficeScorecard';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const checks = (...s: Status[]) => s.map((status) => ({ kind: 'check' as const, status }));

describe('scoreChecks', () => {
  it('reports no score for an empty list', () => {
    expect(scoreChecks([])).toMatchObject({ evaluable: null, coverage: null, enterprise: false });
  });
  it('separates evaluable score from unevaluated coverage', () => {
    const r = scoreChecks(checks('PASS', 'FAIL', 'NOT RUN', 'DEFERRED'));
    expect(r).toMatchObject({ evaluable: 50, coverage: 50, enterprise: false });
  });
  it('requires coverage strictly under 20%', () => {
    expect(scoreChecks(checks('PASS', 'PASS', 'PASS', 'PASS', 'NOT RUN')).enterprise).toBe(false);
    expect(scoreChecks(checks('PASS', 'PASS', 'PASS', 'PASS', 'PASS', 'NOT RUN')).enterprise).toBe(true);
  });
  it('ignores risks and plan steps', () => {
    expect(scoreChecks([{ kind: 'risk', status: null }]).total).toBe(0);
  });
});
