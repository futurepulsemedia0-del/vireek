import { describe, expect, it } from 'vitest';
import { NEVER_WINDOW, createDefaultWindow, describeWindow, inWindowAt, normalizeWindow, windowIssue } from './callRoutingWindow';

describe('normalizeWindow', () => {
  it('keeps a valid window and de-duplicates days', () => {
    expect(normalizeWindow({ days: ['mon', 'mon', 'tue'], from: '18:00', to: '22:00' })).toEqual({ days: ['mon', 'tue'], from: '18:00', to: '22:00' });
  });
  it('null/undefined mean "no window"', () => {
    expect(normalizeWindow(null)).toBeNull();
    expect(normalizeWindow(undefined)).toBeNull();
  });
  it('malformed input becomes a window that never matches', () => {
    for (const bad of ['x', 5, [], {}, { days: ['funday'], from: '09:00', to: '10:00' }, { days: ['mon'], from: '9', to: '10' }, { days: ['mon'], from: '10:00', to: '10:00' }]) {
      expect(normalizeWindow(bad)).toEqual(NEVER_WINDOW);
    }
    expect(inWindowAt(NEVER_WINDOW, { date: '2026-12-09', time: '00:00' })).toBe(false);
  });
});

describe('inWindowAt', () => {
  it('null window always matches', () => {
    expect(inWindowAt(null, { date: '2026-12-09', time: '03:00' })).toBe(true);
  });
  it('overnight window belongs to the day it starts on', () => {
    const w = { days: ['fri' as const], from: '22:00', to: '06:00' };
    expect(inWindowAt(w, { date: '2026-12-11', time: '23:00' })).toBe(true);
    expect(inWindowAt(w, { date: '2026-12-12', time: '05:00' })).toBe(true);
    expect(inWindowAt(w, { date: '2026-12-12', time: '23:00' })).toBe(false);
    expect(inWindowAt(w, { date: '2026-12-11', time: '05:00' })).toBe(false);
  });
});

describe('windowIssue / describeWindow', () => {
  it('flags the three invalid shapes', () => {
    expect(windowIssue({ days: [], from: '08:00', to: '09:00' })).toBe('noDays');
    expect(windowIssue({ days: ['mon'], from: '08:00', to: '08:00' })).toBe('sameTime');
    expect(windowIssue({ days: ['mon'], from: 'x', to: '09:00' })).toBe('badTime');
    expect(windowIssue(createDefaultWindow())).toBeNull();
  });
  it('describes days in Monday-first order', () => {
    expect(describeWindow({ days: ['sun', 'mon'], from: '22:00', to: '06:00' })).toBe('Mon, Sun 22:00–06:00');
  });
});
