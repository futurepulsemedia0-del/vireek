import { describe, expect, it } from 'vitest';
import { barPercent, classifyInspectorError, fmtMs, fmtPct, inspectorNotice, latencyTone, rateTone, reasonValid } from './inspectorView';

describe('formatting helpers', () => {
  it('fmtMs', () => {
    expect(fmtMs(null)).toBe('—');
    expect(fmtMs(Number.NaN)).toBe('—');
    expect(fmtMs(850.4)).toBe('850ms');
    expect(fmtMs(12_500)).toBe('12.5s');
  });
  it('fmtPct', () => {
    expect(fmtPct(undefined)).toBe('—');
    expect(fmtPct(0.9123)).toBe('91.2%');
    expect(fmtPct(0.5, 0)).toBe('50%');
  });
  it('latencyTone follows the 2.5 s / 4 s alert thresholds', () => {
    expect(latencyTone(null)).toBe('none');
    expect(latencyTone(2500)).toBe('good');
    expect(latencyTone(2501)).toBe('warn');
    expect(latencyTone(4001)).toBe('bad');
  });
  it('rateTone', () => {
    expect(rateTone(undefined, 0.9, 0.8)).toBe('none');
    expect(rateTone(0.95, 0.9, 0.8)).toBe('good');
    expect(rateTone(0.85, 0.9, 0.8)).toBe('warn');
    expect(rateTone(0.5, 0.9, 0.8)).toBe('bad');
  });
  it('barPercent never hides a real value and stays within 100', () => {
    expect(barPercent(0, 100)).toBe(0);
    expect(barPercent(5, 0)).toBe(0);
    expect(barPercent(1, 10_000)).toBe(2);
    expect(barPercent(500, 1000)).toBe(50);
    expect(barPercent(5000, 1000)).toBe(100);
  });
  it('reasonValid mirrors the database rule (10..500 chars after trim)', () => {
    expect(reasonValid('too short')).toBe(false);
    expect(reasonValid('   support ticket 4521   ')).toBe(true);
    expect(reasonValid('x'.repeat(501))).toBe(false);
    expect(reasonValid('x'.repeat(500))).toBe(true);
  });
});

describe('inspector error mapping', () => {
  it.each([
    ['step_up_required', '42501', null, 'step_up'],
    ['Step-up required', null, 403, 'step_up'],
    ['inspector_rate_limited', 'SR429', null, 'rate_limited'],
    ['Rate limited', null, 429, 'rate_limited'],
    ['inspector_disabled', '55000', null, 'disabled'],
    ['Inspector is disabled', null, 503, 'disabled'],
    ['Unauthorized', null, 401, 'unauthorized'],
    ['forbidden', '42501', null, 'forbidden'],
    ['Forbidden', null, 403, 'forbidden'],
    ['something else', 'XX000', 500, 'other'],
  ])('%s (%s, %s) → %s', (message, code, status, kind) => {
    expect(classifyInspectorError(message, code, status)).toBe(kind);
  });
  it('step-up wins over the generic 42501 forbidden mapping', () => {
    expect(inspectorNotice('step_up_required', '42501')).toMatch(/sign-in is too old/);
  });
  it('known kinds produce operator text; unknown keeps a capped message; empty gets a default', () => {
    expect(inspectorNotice('inspector_rate_limited', 'SR429')).toMatch(/Hourly inspection limit/);
    expect(inspectorNotice('inspector_disabled')).toMatch(/switched off/);
    expect(inspectorNotice('boom')).toBe('boom');
    expect(inspectorNotice('x'.repeat(500))).toHaveLength(200);
    expect(inspectorNotice(null)).toBe('Request failed.');
  });
});
