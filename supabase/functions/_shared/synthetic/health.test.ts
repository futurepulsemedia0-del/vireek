import { describe, expect, it } from 'vitest';
import { isProbePaused, summarizeProbeHealth, type ProbeHealthRow } from './health';

const row = (region: string, status: string): ProbeHealthRow => ({ target_id: 't-' + region, region, status });

describe('summarizeProbeHealth', () => {
  it('is healthy with no targets or only ok targets', () => {
    expect(summarizeProbeHealth(null, false)).toEqual({ ok: true, detail: null });
    expect(summarizeProbeHealth([], false)).toEqual({ ok: true, detail: null });
    expect(summarizeProbeHealth([row('us-east', 'ok'), row('eu-west', 'ok')], false).ok).toBe(true);
  });

  it('reports unhealthy targets by region and status only', () => {
    const s = summarizeProbeHealth([row('us-east', 'ok'), row('eu-west', 'stale'), row('uk', 'probe_errors')], false);
    expect(s.ok).toBe(false);
    expect(s.detail).toBe('2 probe target(s) not healthy: eu-west:stale, uk:probe_errors');
  });

  it('never fails while deliberately paused', () => {
    expect(summarizeProbeHealth([row('us-east', 'stale')], true)).toEqual({ ok: true, detail: null });
  });

  it('caps the listed targets and the detail length', () => {
    const many = Array.from({ length: 12 }, (_, i) => row(`region-${i}`, 'stale'));
    const s = summarizeProbeHealth(many, false);
    expect(s.detail).toContain('12 probe target(s) not healthy');
    expect(s.detail).toContain('+7 more');
    expect((s.detail ?? '').length).toBeLessThanOrEqual(300);
  });

  it('does not echo unexpected statuses or regions from the database', () => {
    const s = summarizeProbeHealth([row('+15551230001', 'weird<script>')], false);
    expect(s.detail).toBe('1 probe target(s) not healthy: region:unknown');
  });
});

describe('isProbePaused', () => {
  it('is paused only for the explicit value false', () => {
    expect(isProbePaused('false')).toBe(true);
    expect(isProbePaused(' FALSE ')).toBe(true);
    expect(isProbePaused(undefined)).toBe(false);
    expect(isProbePaused('')).toBe(false);
    expect(isProbePaused('true')).toBe(false);
    expect(isProbePaused('0')).toBe(false);
  });
});
