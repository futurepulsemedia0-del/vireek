import { describe, expect, it } from 'vitest';
import { atRiskResult, coldEstimateResult, initialValues, missedCallResult, normalizeCalls, readQuery, writeQuery } from './revenueCalc';

describe('revenueCalc', () => {
  it('matches the published formulas on the defaults', () => {
    expect(missedCallResult(initialValues('calls')).annual).toBeCloseTo(54600);
    expect(coldEstimateResult(initialValues('estimates')).annual).toBeCloseTo(85680);
    expect(atRiskResult(initialValues('risk')).total).toBe(15900);
  });

  it('never lets missed calls exceed total calls', () => {
    expect(normalizeCalls({ ...initialValues('calls'), callsPerWeek: 10, missedPerWeek: 90 }).missedPerWeek).toBe(10);
    expect(readQuery('?callsPerWeek=10&missedPerWeek=100').values.calls.missedPerWeek).toBe(10);
  });

  it('survives a hostile link', () => {
    const { tool, values } = readQuery('?tool=<script>&jobValue=1e99&closeRate=abc');
    expect(tool).toBe('calls');
    expect(values.calls.jobValue).toBe(2000);
    expect(values.calls.closeRate).toBe(30);
  });

  it('round-trips a shared link', () => {
    const start = readQuery('?tool=risk&openEstimates=0&estimateValue=5000');
    expect(readQuery(writeQuery(start.tool, start.values))).toEqual(start);
  });
});
