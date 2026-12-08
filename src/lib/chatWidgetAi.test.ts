import { describe, expect, it } from 'vitest';
import { DEFAULT_AI_SETTINGS, hasAiErrors, normalizeAiSettings, parseKeywords, validateAiSettings, friendlyAiError, type AiSettings } from './chatWidgetAi';

const ok = (over: Partial<AiSettings> = {}): AiSettings => ({ ...DEFAULT_AI_SETTINGS, rules: [], ...over });

describe('normalizeAiSettings', () => {
  it('defaults to human_support', () => {
    expect(normalizeAiSettings(null).answer_mode).toBe('human_support');
    expect(normalizeAiSettings({ answer_mode: 'agent' as never }).answer_mode).toBe('human_support');
  });
  it('drops malformed rules and clamps the cap', () => {
    const s = normalizeAiSettings({ rules: [{ id: '<x>', keywords: ['a b'], answer: 'ok' }, null as never, { keywords: 'x', answer: 1 } as never], daily_cap: 99999 });
    expect(s.rules).toHaveLength(1);
    expect(s.rules[0].id).toBe('r1');
    expect(s.daily_cap).toBe(5000);
  });
});

describe('validateAiSettings', () => {
  it('human_support is always valid', () => {
    expect(hasAiErrors(validateAiSettings(ok()))).toBe(false);
  });
  it('rule_based needs a rule; llm_direct needs a brief', () => {
    expect(validateAiSettings(ok({ answer_mode: 'rule_based' })).rules).toBeTruthy();
    expect(validateAiSettings(ok({ answer_mode: 'llm_direct' })).brief).toBeTruthy();
    expect(hasAiErrors(validateAiSettings(ok({ answer_mode: 'llm_direct', brief: 'We fix furnaces.' })))).toBe(false);
    expect(hasAiErrors(validateAiSettings(ok({ answer_mode: 'rule_based', rules: [{ id: 'r1', keywords: ['hours'], answer: '9-5' }] })))).toBe(false);
  });
  it('rejects incomplete rules and bad caps', () => {
    expect(validateAiSettings(ok({ rules: [{ id: 'r1', keywords: [], answer: 'x' }] })).rules).toBeTruthy();
    expect(validateAiSettings(ok({ rules: [{ id: 'r1', keywords: ['hours'], answer: '' }] })).rules).toBeTruthy();
    expect(validateAiSettings(ok({ daily_cap: -1 })).daily_cap).toBeTruthy();
    expect(validateAiSettings(ok({ daily_cap: 1.5 })).daily_cap).toBeTruthy();
  });
});

describe('parseKeywords / friendlyAiError', () => {
  it('splits on commas, newlines and Arabic commas, dedupes', () => {
    expect(parseKeywords('hours, open\nhours؛ ساعت،کار')).toEqual(['hours', 'open', 'ساعت', 'کار']);
  });
  it('maps database errors', () => {
    expect(friendlyAiError(new Error('CHAT_WIDGET_TURN_NOT_PENDING'))).toContain('already handled');
    expect(friendlyAiError(new Error('boom'))).toContain('Could not save');
  });
});

describe('stats helpers', () => {
  it('normalizes junk and computes the self-serve share', async () => {
    const { normalizeAiStats, selfServePercent } = await import('./chatWidgetAi');
    expect(normalizeAiStats(null).total).toBe(0);
    expect(selfServePercent(normalizeAiStats(null))).toBeNull();
    const s = normalizeAiStats({ days: 30, total: 10, rule: 3, kb: 2, llm: 1, emergency: 0, handoff: 4, bad: 'x', pending: -5 });
    expect(s.pending).toBe(0);
    expect(selfServePercent(s)).toBe(60);
    expect(selfServePercent(normalizeAiStats({ total: 2, rule: 9 }))).toBe(100);
  });
});
