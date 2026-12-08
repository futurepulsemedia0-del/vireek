import { describe, it, expect } from 'vitest';
import { AERIAL_SOURCE_OPTIONS, EMPTY_AERIAL_DRAFT, roofTagLabel, validateAerialDraft } from './aerialImagery';

const NOW = Date.parse('2026-11-25T10:00:00.000Z');
const good = { source: 'drone_own' as const, capturedOn: '2026-11-20', latitude: '49.4521', longitude: '11.0767' };

describe('validateAerialDraft', () => {
  it('accepts a full draft', () => {
    expect(validateAerialDraft(good, NOW)).toEqual({ ok: true, value: { source: 'drone_own', capturedOn: '2026-11-20', latitude: 49.4521, longitude: 11.0767 } });
  });
  it('accepts a draft without GPS', () => {
    const r = validateAerialDraft({ ...good, latitude: '', longitude: ' ' }, NOW);
    expect(r.ok && r.value.latitude).toBeNull();
  });
  it('requires a source and a real, non-future date', () => {
    expect(validateAerialDraft(EMPTY_AERIAL_DRAFT, NOW).ok).toBe(false);
    expect(validateAerialDraft({ ...good, source: '' }, NOW).ok).toBe(false);
    for (const d of ['', '2026-02-30', '26-11-20', '1989-01-01', '2026-11-27']) expect(validateAerialDraft({ ...good, capturedOn: d }, NOW).ok, d).toBe(false);
  });
  it('requires GPS pairs and valid ranges', () => {
    expect(validateAerialDraft({ ...good, longitude: '' }, NOW).ok).toBe(false);
    for (const [a, b] of [['91', '1'], ['1', '181'], ['x', '1'], ['0', '0']]) expect(validateAerialDraft({ ...good, latitude: a, longitude: b }, NOW).ok, `${a},${b}`).toBe(false);
  });
  it('offers every server-side source', () => {
    expect(AERIAL_SOURCE_OPTIONS.map((o) => o.value)).toEqual(['drone_own', 'drone_vendor', 'satellite', 'manned_aircraft', 'other']);
  });
});

describe('roofTagLabel', () => {
  it('humanizes codes', () => {
    expect(roofTagLabel('missing_or_displaced_shingles')).toBe('Missing or displaced shingles');
    expect(roofTagLabel('')).toBe('');
  });
});
