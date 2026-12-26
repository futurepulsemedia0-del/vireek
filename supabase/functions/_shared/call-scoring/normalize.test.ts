import { describe, it, expect } from 'vitest';
import {
  MAX_TRANSCRIPT_CHARS, backoffMinutes, extractJsonObject, isSealedTranscript,
  normalizeIntelligence, prepareTranscript, toScore,
} from './normalize.ts';

const ok = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ call_score: 82, sentiment: 'positive', lead_score: 64, intent: 'quote_request', booking_outcome: 'booked', ...over });

describe('prepareTranscript', () => {
  it('returns short transcripts unchanged (trimmed, LF)', () => {
    expect(prepareTranscript('  a\r\nb  ')).toBe('a\nb');
  });
  it('keeps head and tail within the budget, with an omission marker', () => {
    const t = 'H'.repeat(6000) + 'M'.repeat(9000) + 'T'.repeat(6000);
    const out = prepareTranscript(t);
    expect(out.length).toBeLessThanOrEqual(MAX_TRANSCRIPT_CHARS);
    expect(out.startsWith('HHH')).toBe(true);
    expect(out.endsWith('TTT')).toBe(true);
    expect(out).toMatch(/\[\.\.\. \d+ characters omitted \.\.\.\]/);
  });
  it('reports the exact number of omitted characters', () => {
    const t = 'x'.repeat(20000);
    const out = prepareTranscript(t, 1000);
    const omitted = Number(/\[\.\.\. (\d+) characters/.exec(out)![1]);
    const kept = out.replace(/\n\[\.\.\. \d+ characters omitted \.\.\.\]\n/, '').length;
    expect(kept + omitted).toBe(20000);
    expect(out.length).toBeLessThanOrEqual(1000);
  });
});

describe('extractJsonObject', () => {
  it('parses fenced and prose-wrapped JSON', () => {
    expect(extractJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJsonObject('Here you go: {"a":1} thanks')).toEqual({ a: 1 });
  });
  it('rejects arrays, scalars and garbage', () => {
    expect(extractJsonObject('[1,2]')).toBeNull();
    expect(extractJsonObject('nope')).toBeNull();
    expect(extractJsonObject('')).toBeNull();
  });
});

describe('toScore', () => {
  it('rounds and clamps to 0-100', () => {
    expect(toScore(84.6)).toBe(85);
    expect(toScore(140)).toBe(100);
    expect(toScore(-5)).toBe(0);
    expect(toScore('73')).toBe(73);
    expect(toScore(0)).toBe(0);
  });
  it('rejects missing, blank, non-numeric and ambiguous 0-1 values', () => {
    for (const v of [undefined, null, '', '  ', 'high', NaN, Infinity, true, 0.85, '0.5']) expect(toScore(v)).toBeNull();
  });
});

describe('normalizeIntelligence', () => {
  it('accepts a valid reply', () => {
    const r = normalizeIntelligence(ok())!;
    expect(r).toMatchObject({ call_score: 82, lead_score: 64, sentiment: 'positive', booking_outcome: 'booked', intent: 'quote_request' });
    expect(r.memory_facts).toEqual([]);
    expect(r.objections_resolved).toBeNull();
  });
  it('returns null (never a fake 50) when a score is missing or invalid', () => {
    expect(normalizeIntelligence(JSON.stringify({ lead_score: 10 }))).toBeNull();
    expect(normalizeIntelligence(ok({ call_score: 'n/a' }))).toBeNull();
    expect(normalizeIntelligence(ok({ lead_score: undefined }))).toBeNull();
    expect(normalizeIntelligence('not json')).toBeNull();
  });
  it('falls back to safe enums for unknown sentiment/outcome', () => {
    const r = normalizeIntelligence(ok({ sentiment: 'furious', booking_outcome: 'maybe' }))!;
    expect(r.sentiment).toBe('neutral');
    expect(r.booking_outcome).toBe('not_applicable');
  });
  it('normalizes intent to snake_case and caps it', () => {
    expect(normalizeIntelligence(ok({ intent: ' Emergency Repair! ' }))!.intent).toBe('emergency_repair');
    expect(normalizeIntelligence(ok({ intent: '!!!' }))!.intent).toBe('unknown');
    expect(normalizeIntelligence(ok({ intent: 'a'.repeat(300) }))!.intent.length).toBe(100);
  });
  it('dedupes, trims and caps lists; ignores non-strings', () => {
    const r = normalizeIntelligence(ok({
      objections_raised: ['Price', 'price', ' ', 7, 'wants other quotes'],
      objections_resolved: true,
      upsell_opportunities: Array.from({ length: 9 }, (_, i) => `addon ${i}`),
    }))!;
    expect(r.objections_raised).toEqual(['Price', 'wants other quotes']);
    expect(r.objections_resolved).toBe(true);
    expect(r.upsell_opportunities).toHaveLength(5);
  });
  it('drops objections_resolved when there are no objections', () => {
    expect(normalizeIntelligence(ok({ objections_raised: [], objections_resolved: true }))!.objections_resolved).toBeNull();
  });
  it('strips control characters and caps free text', () => {
    const r = normalizeIntelligence(ok({ coaching_tip: 'a\u0000b\u0007c', missed_opportunity_reason: 'x'.repeat(900) }))!;
    expect(r.coaching_tip).toBe('a b c');
    expect(r.missed_opportunity_reason).toHaveLength(500);
  });
  it('always returns memory_facts as an array (webhook relies on .length)', () => {
    expect(Array.isArray(normalizeIntelligence(ok())!.memory_facts)).toBe(true);
    expect(normalizeIntelligence(ok({ memory_facts: ['has a dog named Rex', 'x', 5] }))!.memory_facts).toEqual(['has a dog named Rex']);
  });
});

describe('backoffMinutes / isSealedTranscript', () => {
  it('doubles from 5 minutes and caps at 6 hours', () => {
    expect([1, 2, 3, 4].map(backoffMinutes)).toEqual([5, 10, 20, 40]);
    expect(backoffMinutes(20)).toBe(360);
    expect(backoffMinutes(0)).toBe(5);
  });
  it('detects sealed markers only', () => {
    expect(isSealedTranscript('sealed://abc')).toBe(true);
    expect(isSealedTranscript('AGENT: hi')).toBe(false);
    expect(isSealedTranscript(null)).toBe(false);
  });
});
