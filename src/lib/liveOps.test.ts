import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

import { buildOpsFeed, deadlineUrgency, durationParts, filterFeed, maskPhone, moveSelection, wallName, type FeedInput } from '@/lib/liveOps';
import type { LiveCallRow } from '@/lib/liveCalls';
import type { QueueItem } from '@/lib/callQueue';

const NOW = Date.parse('2026-12-26T12:00:00Z');
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();

const call = (over: Partial<LiveCallRow>): LiveCallRow =>
  ({ id: 'c1', status: 'in_progress', started_at: ago(1), ended_at: null, is_emergency: false, wants_human: false, human_transfer_requested: false, sentiment: 'neutral', sentiment_score: 0, caller_phone: '+15125550100', caller_name: 'Ann', intent: null, ...over }) as LiveCallRow;

const queued = (over: Partial<QueueItem>): QueueItem =>
  ({ key: 'k1', reason: 'callback', customerName: 'Bo', phone: '(512) 555-0111', occurredAt: ago(60), ...over }) as QueueItem;

const input = (over: Partial<FeedInput>): FeedInput => ({ liveCalls: [], queue: [], messages: [], voicemails: [], triage: [], ...over });

describe('buildOpsFeed', () => {
  it('puts the emergency first, then the call that wants a person, then the queue', () => {
    const feed = buildOpsFeed(
      input({
        liveCalls: [call({ id: 'h', wants_human: true, caller_phone: '+15125550101' }), call({ id: 'e', is_emergency: true, caller_phone: '+15125550102' })],
        queue: [queued({})],
      }),
      NOW,
    );
    expect(feed.map((i) => i.kind)).toEqual(['emergency', 'live', 'callback']);
  });

  it('leaves calls Sarah is handling and ended calls out of the queue', () => {
    expect(buildOpsFeed(input({ liveCalls: [call({}), call({ id: 'x', status: 'ended', wants_human: true, ended_at: ago(1) })] }), NOW)).toEqual([]);
  });

  it('lists one person once, across phone formats', () => {
    const feed = buildOpsFeed(
      input({
        queue: [queued({ phone: '(512) 555-0111' })],
        voicemails: [{ id: 'v', source: 'pbx', callerPhone: '+15125550111', callerName: null, receivedAt: ago(5), durationSeconds: 9, listenedAt: null, transcriptStatus: null, hasAudio: true }],
      }),
      NOW,
    );
    expect(feed).toHaveLength(1);
    expect(feed[0].also).toHaveLength(1);
    expect(filterFeed(feed, 'voicemail')).toHaveLength(1);
    expect(filterFeed(feed, 'callback')).toHaveLength(1);
  });

  it('keeps money follow-ups on the Call Queue page', () => {
    expect(buildOpsFeed(input({ queue: [queued({ reason: 'unpaid_invoice' })] }), NOW)).toEqual([]);
  });
});

describe('helpers', () => {
  it('ranks overdue above in-time work', () => {
    expect(deadlineUrgency(-1, false)).toBeGreaterThan(deadlineUrgency(1, true));
  });
  it('masks numbers and never shows a number as a name on shared screens', () => {
    expect(maskPhone('+1 (512) 555-0142')).toBe('•••-••42');
    expect(wallName('+15125550142')).toBeNull();
    expect(wallName('Ann')).toBe('Ann');
  });
  it('clamps keyboard movement', () => {
    const feed = buildOpsFeed(input({ queue: [queued({})] }), NOW);
    expect(moveSelection(feed, null, -1)).toBe(feed[0].id);
    expect(moveSelection([], null, 1)).toBeNull();
  });
  it('picks a readable unit', () => {
    expect(durationParts(-5)).toEqual({ unit: 'min', n: 5 });
    expect(durationParts(180)).toEqual({ unit: 'hour', n: 3 });
    expect(durationParts(-4320)).toEqual({ unit: 'day', n: 3 });
  });
});
