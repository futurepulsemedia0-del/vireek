import { describe, expect, it } from 'vitest';
import { deriveRuntimeMode, mapRoutingError, summarizeDecisions } from '@/lib/callRoutingRuntime';

describe('deriveRuntimeMode', () => {
  it('runtime is the master switch', () => {
    expect(deriveRuntimeMode(false, false)).toBe('off');
    expect(deriveRuntimeMode(false, true)).toBe('off');
    expect(deriveRuntimeMode(true, false)).toBe('shadow');
    expect(deriveRuntimeMode(true, true)).toBe('live');
  });
});

describe('summarizeDecisions', () => {
  it('empty window', () => {
    expect(summarizeDecisions([])).toEqual({ total: 0, agreePercent: null, errors: 0 });
  });
  it('rounds the agreement and excludes errored evaluations from the percentage', () => {
    const rows = [
      { agrees: true, error_code: null }, { agrees: true, error_code: null }, { agrees: false, error_code: null },
      { agrees: false, error_code: 'timeout' }, { agrees: null, error_code: 'engine_error' },
    ];
    expect(summarizeDecisions(rows)).toEqual({ total: 5, agreePercent: 67, errors: 2 });
  });
  it('only errors -> no percentage', () => {
    expect(summarizeDecisions([{ agrees: false, error_code: 'timeout' }])).toEqual({ total: 1, agreePercent: null, errors: 1 });
  });
});

describe('mapRoutingError', () => {
  it('maps the SQLSTATEs raised by the RPCs', () => {
    expect(mapRoutingError({ code: '40001' })).toBe('conflict');
    expect(mapRoutingError({ code: '22023', message: 'call_routing_invalid: x' })).toBe('invalid');
    expect(mapRoutingError({ code: '42501' })).toBe('forbidden');
    expect(mapRoutingError({ code: '28000' })).toBe('forbidden');
    expect(mapRoutingError({ code: 'P0002' })).toBe('unknown');
    expect(mapRoutingError(null)).toBe('unknown');
    expect(mapRoutingError('boom')).toBe('unknown');
  });
});
