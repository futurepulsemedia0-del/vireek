import { describe, expect, it, vi } from 'vitest';
import { ALERT_MAX_AGE_MS, createRinger, isRingerType, patternFor, pendingAlerts, RING_MAX_AGE_MS, safeAppPath, shouldRing } from './alertRinger';

const NOW = Date.parse('2029-04-03T12:00:00Z');
const at = (agoMs: number) => new Date(NOW - agoMs).toISOString();
const row = (id: string, type: string, agoMs = 1000, extra: Record<string, unknown> = {}) => ({ id, type, created_at: at(agoMs), ...extra });

describe('pendingAlerts', () => {
  it('keeps only unacknowledged, unread, fresh alert types and orders emergency first, then newest', () => {
    const items = [
      row('lead', 'new_lead', 1000),
      row('old-em', 'emergency_call', ALERT_MAX_AGE_MS + 1),
      row('missed', 'missed_call', 2000),
      row('em', 'emergency_call', 5000),
      row('acked', 'emergency_call', 10, { acknowledged_at: '2029-04-03T11:59:59Z' }),
      row('read', 'missed_call', 10, { is_read: true }),
      row('other', 'job_update', 10),
      row('bad-date', 'emergency_call', 0, { created_at: 'nope' }),
      row('lead2', 'new_lead', 500),
    ];
    expect(pendingAlerts(items, NOW).map((n) => n.id)).toEqual(['em', 'missed', 'lead2', 'lead']);
  });
  it('honours dismissed ids and is empty for no input', () => {
    expect(pendingAlerts([row('a', 'new_lead')], NOW, new Set(['a']))).toEqual([]);
    expect(pendingAlerts([], NOW)).toEqual([]);
  });
});

describe('helpers', () => {
  it('types, ring freshness, patterns', () => {
    expect(isRingerType('emergency_call')).toBe(true);
    expect(isRingerType('job_update')).toBe(false);
    expect(isRingerType(undefined)).toBe(false);
    expect(shouldRing(row('a', 'emergency_call', RING_MAX_AGE_MS), NOW)).toBe(true);
    expect(shouldRing(row('a', 'emergency_call', RING_MAX_AGE_MS + 1), NOW)).toBe(false);
    expect(patternFor('emergency_call').cycles).toBeGreaterThan(patternFor('missed_call').cycles);
    expect(patternFor('new_lead')).toEqual({ cycles: 1, intervalMs: 0 });
  });
  it('safeAppPath accepts app paths only', () => {
    expect(safeAppPath('/dashboard/calls?id=1#x')).toBe('/dashboard/calls?id=1#x');
    for (const bad of ['https://evil.test', '//evil.test', '/\\evil', 'javascript:alert(1)', 'dashboard', '', null, undefined, 5, '/a\nb'])
      expect(safeAppPath(bad), String(bad)).toBeNull();
  });
});

function harness(playResult = true) {
  const timers: Array<{ fn: () => void; ms: number; live: boolean }> = [];
  const played: string[] = [];
  const blockedEvents: boolean[] = [];
  const vibrate = vi.fn();
  let ok = playResult;
  const ringer = createRinger({
    playTone: (t) => { if (ok) played.push(t); return ok; },
    vibrate,
    setTimer: (fn, ms) => { const t = { fn, ms, live: true }; timers.push(t); return t; },
    clearTimer: (h) => { (h as { live: boolean }).live = false; },
    onBlockedChange: (b) => blockedEvents.push(b),
  });
  const tick = () => { const t = timers.find((x) => x.live); if (t) { t.live = false; t.fn(); } return !!t; };
  return { ringer, played, tick, vibrate, blockedEvents, setOk: (v: boolean) => { ok = v; } };
}

describe('createRinger', () => {
  it('emergency rings immediately, repeats on the interval and stops after its cycles', () => {
    const h = harness();
    h.ringer.sync([{ id: 'e1', type: 'emergency_call' }]);
    expect(h.played).toEqual(['emergency_call']);
    expect(h.vibrate).toHaveBeenCalledTimes(1);
    let n = 0;
    while (h.tick()) n++;
    expect(n).toBe(patternFor('emergency_call').cycles - 1);
    expect(h.played).toHaveLength(patternFor('emergency_call').cycles);
  });
  it('re-sync with the same alert never restarts or double-rings, even after it finished', () => {
    const h = harness();
    h.ringer.sync([{ id: 'l1', type: 'new_lead' }]);
    h.ringer.sync([{ id: 'l1', type: 'new_lead' }]);
    h.ringer.sync([{ id: 'l1', type: 'new_lead' }]);
    expect(h.played).toHaveLength(1);
  });
  it('removing an alert from the desired set (acknowledged elsewhere) stops its timer', () => {
    const h = harness();
    h.ringer.sync([{ id: 'e1', type: 'emergency_call' }]);
    h.ringer.sync([]);
    expect(h.tick()).toBe(false);
    expect(h.played).toHaveLength(1);
  });
  it('silence stops one alert for good while others keep ringing', () => {
    const h = harness();
    h.ringer.sync([{ id: 'e1', type: 'emergency_call' }, { id: 'm1', type: 'missed_call' }]);
    h.ringer.silence('e1');
    h.ringer.sync([{ id: 'e1', type: 'emergency_call' }, { id: 'm1', type: 'missed_call' }]);
    const before = h.played.length;
    while (h.tick());
    expect(h.played.slice(before)).toEqual(['missed_call']);
  });
  it('reports blocked audio and rings again on resume()', () => {
    const h = harness(false);
    h.ringer.sync([{ id: 'e1', type: 'emergency_call' }]);
    expect(h.ringer.isBlocked()).toBe(true);
    expect(h.blockedEvents).toEqual([true]);
    expect(h.vibrate).not.toHaveBeenCalled();
    h.setOk(true);
    h.ringer.resume();
    expect(h.played).toEqual(['emergency_call']);
    expect(h.ringer.isBlocked()).toBe(false);
    expect(h.blockedEvents).toEqual([true, false]);
  });
  it('stopAll clears everything and the blocked state', () => {
    const h = harness(false);
    h.ringer.sync([{ id: 'e1', type: 'emergency_call' }]);
    h.ringer.stopAll();
    expect(h.tick()).toBe(false);
    expect(h.ringer.isBlocked()).toBe(false);
  });
});
