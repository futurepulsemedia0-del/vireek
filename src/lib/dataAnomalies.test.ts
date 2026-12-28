import { describe, expect, it } from 'vitest';
import { evaluateAnomaly } from './dataAnomalies';

describe('evaluateAnomaly', () => {
  it('flags a large drop and a large rise', () => {
    expect(evaluateAnomaly([4, 10, 10, 10, 10])).toMatchObject({ pct: -60, state: 'down' });
    expect(evaluateAnomaly([20, 10, 10, 10, 10])).toMatchObject({ pct: 100, state: 'up' });
  });
  it('ignores small absolute changes', () => {
    expect(evaluateAnomaly([1, 2, 2, 2, 2]).state).toBe('normal');
  });
  it('does not judge without enough history', () => {
    expect(evaluateAnomaly([5, 5, 5, 0, 0]).state).toBe('insufficient');
    expect(evaluateAnomaly([5, 5]).state).toBe('insufficient');
  });
});
