import { describe, expect, it } from 'vitest';
import { buildTimeline } from './timeline';

const now = Date.parse('2026-01-10T12:00:00Z');
const call = (id: string, at: string, isEmergency = false) => ({ id, at, isEmergency, durationSeconds: 1, status: 'completed', callerMasked: '***1' });

describe('buildTimeline', () => {
  it('keeps the last 72 hours, newest first, and marks emergencies', () => {
    const out = buildTimeline(
      {
        recentCalls: [call('old', '2026-01-01T00:00:00Z'), call('a', '2026-01-09T00:00:00Z'), call('bad', 'nope')],
        staffAccess: [{ id: 's', staffEmail: null, action: 'account_view', targetAccountId: null, reason: null, createdAt: '2026-01-10T11:00:00Z' }],
      },
      now,
    );
    expect(out.map((e) => e.id)).toEqual(['staff-s', 'call-a']);
    expect(buildTimeline({ recentCalls: [call('e', '2026-01-10T00:00:00Z', true)], staffAccess: [] }, now)[0].kind).toBe('emergency');
  });
});
