import { describe, expect, it } from 'vitest';
import {
  attachPostIncident, countHistory, formatDuration, formatUptime, parseIncident, parseIncidentsPage,
  parsePostmortems, parsePublicSummary,
} from './publicStatus';

const ID1 = '3f0a6a52-6c0e-4c53-9a4d-0b8f0c6c1d11';
const ID2 = '3f0a6a52-6c0e-4c53-9a4d-0b8f0c6c1d12';
const inc = (over: Record<string, unknown> = {}) => ({
  id: ID1, title: 'Call answering delayed', impact: 'minor', status: 'resolved', component_id: 'voice-ai', summary: 'Calls rang longer.',
  started_at: '2026-11-01T10:00:00Z', resolved_at: '2026-11-01T10:40:00Z', updates: [{ status: 'resolved', message: 'Fixed.', at: '2026-11-01T10:40:00Z' }], ...over,
});
const summary = (over: Record<string, unknown> = {}) => ({
  generated_at: '2026-12-06T09:00:00Z', status: 'operational', uptime_basis: 'reported_incidents',
  components: [{ id: 'voice-ai', name: 'Sarah', description: 'Answers calls', status: 'operational', uptime_percent: 99.95,
    history: [{ date: '2026-12-05', status: 'operational', outage_minutes: 0 }, { date: '2026-12-04', status: 'no_data', outage_minutes: null }] }],
  active_incidents: [], scheduled_maintenance: [], synthetic_probes: { voice_availability_30d: null, samples_30d: 3 }, ...over,
});

describe('formatUptime (never claims more than was measured)', () => {
  it('shows nothing without a computed value', () => {
    expect(formatUptime(null)).toBeNull();
    expect(formatUptime(Number.NaN)).toBeNull();
    expect(formatUptime(101)).toBeNull();
    expect(formatUptime(-1)).toBeNull();
  });
  it('truncates instead of rounding up, so 99.9999 never reads as 100%', () => {
    expect(formatUptime(99.9999)).toBe('99.999%');
    expect(formatUptime(99.5)).toBe('99.5%');
    expect(formatUptime(100)).toBe('100%');
    expect(formatUptime(99.95)).toBe('99.95%');
  });
});

describe('parsePublicSummary', () => {
  it('parses a valid summary and keeps null uptime as null', () => {
    const s = parsePublicSummary(summary({ components: [{ id: 'api', name: 'API', description: null, status: 'degraded', uptime_percent: null, history: [] }] }));
    expect(s?.components[0]).toMatchObject({ id: 'api', status: 'degraded', uptimePercent: null, history: [] });
    expect(s?.voiceAvailability30d).toBeNull();
    expect(s?.probeSamples30d).toBe(3);
  });
  it('rejects malformed payloads instead of guessing', () => {
    expect(parsePublicSummary(null)).toBeNull();
    expect(parsePublicSummary({})).toBeNull();
    expect(parsePublicSummary(summary({ status: 'great' }))).toBeNull();
    expect(parsePublicSummary(summary({ generated_at: 'yesterday' }))).toBeNull();
  });
  it('drops bad components and bad history days, keeps good ones', () => {
    const s = parsePublicSummary(summary({ components: [
      { id: 'a', name: 'A', status: 'operational', history: [{ date: '2026-12-05', status: 'operational' }, { date: 'x', status: 'operational' }, { date: '2026-12-04', status: 'amazing' }] },
      { id: '', name: 'B', status: 'operational' }, { id: 'c', name: 'C', status: 'weird' }, 'junk',
    ] }));
    expect(s?.components).toHaveLength(1);
    expect(s?.components[0].history).toHaveLength(1);
  });
  it('rejects out-of-range uptime values', () => {
    const s = parsePublicSummary(summary({ components: [{ id: 'a', name: 'A', status: 'operational', uptime_percent: 140, history: [] }] }));
    expect(s?.components[0].uptimePercent).toBeNull();
  });
});

describe('incidents and post-incident summaries', () => {
  it('parses incidents and rejects invalid ones', () => {
    expect(parseIncident(inc())).toMatchObject({ id: ID1, impact: 'minor', status: 'resolved', updates: [{ message: 'Fixed.' }] });
    expect(parseIncident(inc({ impact: 'huge' }))).toBeNull();
    expect(parseIncident(inc({ id: 'nope' }))).toBeNull();
    expect(parseIncident(inc({ started_at: 'soon' }))).toBeNull();
    expect(parseIncidentsPage({ incidents: [inc(), 'junk'], next_cursor: null })).toHaveLength(1);
    expect(parseIncidentsPage({})).toBeNull();
  });
  const pm = { incident_id: ID1, summary: 'What happened in plain words.', root_cause: 'Why.', customer_impact: 'Who.', follow_ups: 'Next.', published_at: '2026-11-02T08:00:00Z' };
  it('parses published summaries only when complete enough', () => {
    expect(parsePostmortems([pm, { ...pm, incident_id: 'bad' }, { ...pm, summary: '' }, { ...pm, published_at: 'x' }])).toHaveLength(1);
    expect(parsePostmortems('nope')).toEqual([]);
  });
  it('attaches a summary to its RESOLVED incident only, newest first', () => {
    const open = parseIncident(inc({ id: ID2, status: 'monitoring', resolved_at: null, started_at: '2026-12-01T00:00:00Z' }))!;
    const done = parseIncident(inc())!;
    const list = attachPostIncident([done, open], parsePostmortems([pm, { ...pm, incident_id: ID2 }]));
    expect(list.map((i) => i.id)).toEqual([ID2, ID1]);
    expect(list[0].postIncident).toBeNull();
    expect(list[1].postIncident?.summary).toBe('What happened in plain words.');
  });
});

describe('history helpers', () => {
  it('counts no_data separately and never as operational', () => {
    const c = countHistory([
      { date: '1', status: 'operational', outageMinutes: 0 }, { date: '2', status: 'no_data', outageMinutes: null },
      { date: '3', status: 'outage', outageMinutes: 30 }, { date: '4', status: 'degraded', outageMinutes: 0 },
    ]);
    expect(c).toEqual({ operational: 1, degraded: 1, outage: 1, noData: 1, trackedDays: 3 });
  });
  it('formats durations', () => {
    expect(formatDuration('2026-11-01T10:00:00Z', '2026-11-01T10:40:00Z')).toBe('40 min');
    expect(formatDuration('2026-11-01T10:00:00Z', '2026-11-01T12:00:00Z')).toBe('2 h');
    expect(formatDuration('2026-11-01T10:00:00Z', '2026-11-01T11:05:00Z')).toBe('1 h 5 min');
    expect(formatDuration('2026-11-01T10:00:00Z', null)).toBeNull();
  });
});
