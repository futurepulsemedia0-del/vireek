import { describe, expect, it } from 'vitest';
import {
  PAGE_SIZE, formatClock, itemKey, mergePage, nextCursor, parseInboxRows, setListened, transcriptAvailable, unheardIn,
  type VoicemailItem,
} from '@/lib/voicemailInbox';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

const row = (over: Record<string, unknown> = {}) => ({
  id: A, source: 'pbx', caller_phone: '+15551234567', caller_name: null, received_at: '2029-04-10T10:00:00Z',
  duration_seconds: 42, listened_at: null, transcript_status: 'completed', has_audio: true, ...over,
});

const item = (over: Partial<VoicemailItem> = {}): VoicemailItem => ({
  id: A, source: 'pbx', callerPhone: null, callerName: null, receivedAt: '2029-04-10T10:00:00Z',
  durationSeconds: 5, listenedAt: null, transcriptStatus: null, hasAudio: null, ...over,
});

describe('parseInboxRows', () => {
  it('maps a valid row', () => {
    expect(parseInboxRows([row()])).toEqual([{
      id: A, source: 'pbx', callerPhone: '+15551234567', callerName: null, receivedAt: '2029-04-10T10:00:00Z',
      durationSeconds: 42, listenedAt: null, transcriptStatus: 'completed', hasAudio: true,
    }]);
  });
  it('returns [] for non-arrays', () => {
    expect(parseInboxRows(null)).toEqual([]);
    expect(parseInboxRows({})).toEqual([]);
  });
  it('drops rows with a bad id, source or timestamp', () => {
    expect(parseInboxRows([row({ id: 'nope' }), row({ source: 'x' }), row({ received_at: 'yesterday' }), row({ received_at: null }), 7, null])).toEqual([]);
  });
  it('keeps the same id from different sources, drops exact duplicates', () => {
    const out = parseInboxRows([row(), row(), row({ source: 'legacy', transcript_status: null, has_audio: null })]);
    expect(out.map(itemKey)).toEqual([`pbx:${A}`, `legacy:${A}`]);
  });
  it('normalises odd optional values', () => {
    const [v] = parseInboxRows([row({ duration_seconds: -3, listened_at: 'garbage', transcript_status: 'weird', has_audio: 'yes', caller_phone: '' })]);
    expect(v.durationSeconds).toBeNull();
    expect(v.listenedAt).toBeNull();
    expect(v.transcriptStatus).toBeNull();
    expect(v.hasAudio).toBeNull();
    expect(v.callerPhone).toBeNull();
  });
  it('floors fractional durations', () => {
    expect(parseInboxRows([row({ duration_seconds: 9.9 })])[0].durationSeconds).toBe(9);
  });
});

describe('paging', () => {
  it('mergePage does not duplicate and keeps order', () => {
    const a = item({ id: A });
    const b = item({ id: B });
    expect(mergePage([a], [a, b]).map(itemKey)).toEqual([`pbx:${A}`, `pbx:${B}`]);
  });
  it('nextCursor is null for a short page', () => {
    expect(nextCursor([item()])).toBeNull();
    expect(nextCursor([])).toBeNull();
  });
  it('nextCursor points at the last item of a full page', () => {
    const page = Array.from({ length: PAGE_SIZE }, (_, i) => item({ id: i === PAGE_SIZE - 1 ? B : A, receivedAt: `2029-04-10T10:00:${String(59 - i).padStart(2, '0')}Z` }));
    expect(nextCursor(page)).toEqual({ before: page[PAGE_SIZE - 1].receivedAt, beforeId: B });
  });
});

describe('listened state', () => {
  it('setListened only touches the matching source:id', () => {
    const items = [item({ source: 'pbx' }), item({ source: 'legacy' })];
    const out = setListened(items, `legacy:${A}`, '2029-04-10T11:00:00Z');
    expect(out[0].listenedAt).toBeNull();
    expect(out[1].listenedAt).toBe('2029-04-10T11:00:00Z');
    expect(items[1].listenedAt).toBeNull();
  });
  it('unheardIn counts items without listenedAt', () => {
    expect(unheardIn([item(), item({ listenedAt: '2029-04-10T11:00:00Z' })])).toBe(1);
  });
});

describe('formatClock', () => {
  it('formats m:ss', () => {
    expect(formatClock(0)).toBe('—');
    expect(formatClock(null)).toBe('—');
    expect(formatClock(-1)).toBe('—');
    expect(formatClock(5)).toBe('0:05');
    expect(formatClock(65)).toBe('1:05');
    expect(formatClock(600)).toBe('10:00');
  });
});

describe('transcriptAvailable', () => {
  it('legacy is always attempted; pbx only when completed', () => {
    expect(transcriptAvailable({ source: 'legacy', transcriptStatus: null })).toBe(true);
    expect(transcriptAvailable({ source: 'pbx', transcriptStatus: 'completed' })).toBe(true);
    expect(transcriptAvailable({ source: 'pbx', transcriptStatus: 'pending' })).toBe(false);
    expect(transcriptAvailable({ source: 'pbx', transcriptStatus: 'failed' })).toBe(false);
  });
});
