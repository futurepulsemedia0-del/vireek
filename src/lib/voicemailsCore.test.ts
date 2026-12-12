import { describe, expect, it } from 'vitest';
import { VOICEMAIL_PAGE_SIZE, countUnheard, formatClock, nextCursor, parseVoicemailRows } from './voicemailsCore';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'a1', caller_name: 'Ann', caller_phone: '+15550001', call_datetime: '2029-01-02T10:00:00Z',
  duration_seconds: 75, listened_at: null, is_emergency: false, pbx_voicemail_id: null, ...over,
});

describe('parseVoicemailRows', () => {
  it('maps a valid row', () => {
    expect(parseVoicemailRows([row({ pbx_voicemail_id: 'v1', is_emergency: true })])).toEqual([{
      id: 'a1', callerName: 'Ann', callerPhone: '+15550001', callDatetime: '2029-01-02T10:00:00Z',
      durationSeconds: 75, listenedAt: null, isEmergency: true, pbxVoicemailId: 'v1',
    }]);
  });
  it('drops malformed rows and non-arrays without throwing', () => {
    expect(parseVoicemailRows(null)).toEqual([]);
    expect(parseVoicemailRows({})).toEqual([]);
    expect(parseVoicemailRows([null, 3, 'x', row({ id: '' }), row({ call_datetime: 'not a date' }), row({ call_datetime: null })])).toEqual([]);
  });
  it('sanitises optional fields', () => {
    const [r] = parseVoicemailRows([row({ duration_seconds: -5, caller_name: '', is_emergency: 'yes', caller_phone: 7 })]);
    expect(r.durationSeconds).toBeNull();
    expect(r.callerName).toBeNull();
    expect(r.callerPhone).toBeNull();
    expect(r.isEmergency).toBe(false);
  });
});

describe('nextCursor', () => {
  const page = (n: number) => parseVoicemailRows(Array.from({ length: n }, (_, i) => row({ id: `id${i}`, call_datetime: `2029-01-02T10:00:${String(59 - i).padStart(2, '0')}Z` })));
  it('is null for a short or empty page', () => {
    expect(nextCursor([])).toBeNull();
    expect(nextCursor(page(VOICEMAIL_PAGE_SIZE - 1))).toBeNull();
  });
  it('points at the last row of a full page', () => {
    const p = page(VOICEMAIL_PAGE_SIZE);
    expect(nextCursor(p)).toEqual({ before: p[p.length - 1].callDatetime, beforeId: p[p.length - 1].id });
  });
});

describe('formatClock / countUnheard', () => {
  it('formats m:ss and rejects bad input', () => {
    expect(formatClock(75)).toBe('1:15');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(null)).toBeNull();
    expect(formatClock(-1)).toBeNull();
    expect(formatClock(Number.NaN)).toBeNull();
  });
  it('counts unheard', () => {
    expect(countUnheard(parseVoicemailRows([row(), row({ id: 'b', listened_at: '2029-01-03T00:00:00Z' })]))).toBe(1);
  });
});
