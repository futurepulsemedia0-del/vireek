import { describe, expect, it } from 'vitest';
import { minutesOf, outcomeOf, safetyOf, suggestionOf } from './resolutionConsole';

describe('resolution console rules', () => {
  it('never treats an unanswered case as safe', () => {
    expect(safetyOf({ safety_hold: false, turns: 0 })).toBe('unknown');
    expect(suggestionOf({ safety_hold: false, turns: 0, probability: 90 }, 55)).toBeNull();
  });
  it('puts safety above probability', () => {
    expect(suggestionOf({ safety_hold: true, turns: 3, probability: 99 }, 55)).toBe('truck');
    expect(outcomeOf({ safety_hold: true, status: 'resolved_remotely' })).toBe('emergency');
  });
  it('applies the threshold and measures duration', () => {
    expect(suggestionOf({ safety_hold: false, turns: 1, probability: 55 }, 55)).toBe('remote');
    expect(minutesOf({ created_at: '2026-01-01T00:00:00Z', resolved_at: '2026-01-01T00:07:00Z', decided_at: null })).toBe(7);
  });
});
