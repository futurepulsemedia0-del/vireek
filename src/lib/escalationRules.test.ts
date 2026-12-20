import { describe, expect, it } from 'vitest';
import { cleanEscalationRules, hasBlockingIssues, normalizeForwardingInput } from './escalationRules';
import type { BusinessProfileEscalationRule as Rule } from '@/lib/supabase';

const rule = (o: Partial<Rule>): Rule => ({ id: 'r1', trigger: 'human_request', action: 'transfer', target: '', ...o });

describe('cleanEscalationRules', () => {
  it('normalizes a US transfer target to E.164', () => {
    const { rules, issues } = cleanEscalationRules([rule({ target: '(415) 555-2671' })], 'US');
    expect(rules[0].target).toBe('+14155552671');
    expect(issues).toEqual([]);
  });
  it('blocks a phone target that cannot be normalized and keeps what was typed', () => {
    const { rules, issues } = cleanEscalationRules([rule({ target: '555-0003' })], 'US');
    expect(issues).toEqual([{ ruleId: 'r1', code: 'invalid_phone', blocking: true }]);
    expect(hasBlockingIssues(issues)).toBe(true);
    expect(rules[0].target).toBe('555-0003');
  });
  it('drops empty targets', () => {
    expect(cleanEscalationRules([rule({ target: '   ' })], 'US').rules).toEqual([]);
  });
  it('validates email targets and does not alter them', () => {
    const ok = cleanEscalationRules([rule({ id: 'a', trigger: 'emergency', action: 'email', target: ' oncall@acme.com ' })], 'US');
    expect(ok.rules[0].target).toBe('oncall@acme.com');
    expect(ok.issues).toEqual([]);
    const bad = cleanEscalationRules([rule({ id: 'b', trigger: 'emergency', action: 'email', target: 'not-an-email' })], 'US');
    expect(bad.issues[0]).toMatchObject({ ruleId: 'b', code: 'invalid_email', blocking: true });
  });
  it('warns, without blocking, when a human_request rule is sms/email', () => {
    const { issues } = cleanEscalationRules([rule({ action: 'sms', target: '+14155552671' })], 'US');
    expect(issues).toEqual([{ ruleId: 'r1', code: 'only_transfer_used_for_human_request', blocking: false }]);
    expect(hasBlockingIssues(issues)).toBe(false);
  });
  it('warns on a second human_request transfer rule (only the first is used by the backend)', () => {
    const { issues } = cleanEscalationRules(
      [rule({ id: 'a', target: '+14155552671' }), rule({ id: 'b', target: '+14155552672' })],
      'US',
    );
    expect(issues).toEqual([{ ruleId: 'b', code: 'duplicate_human_transfer', blocking: false }]);
  });
  it('trims and caps notes', () => {
    const { rules } = cleanEscalationRules([rule({ target: '+14155552671', note: `  ${'x'.repeat(300)}  ` })], 'US');
    expect(rules[0].note).toHaveLength(120);
    expect(cleanEscalationRules([rule({ target: '+14155552671', note: '  ' })], 'US').rules[0].note).toBeUndefined();
  });
});

describe('normalizeForwardingInput', () => {
  it('allows clearing, normalizes valid input, rejects junk', () => {
    expect(normalizeForwardingInput('  ', 'US')).toEqual({ ok: true, value: null });
    expect(normalizeForwardingInput('(415) 555-2671', 'US')).toEqual({ ok: true, value: '+14155552671' });
    expect(normalizeForwardingInput('call me', 'US')).toEqual({ ok: false });
  });
});
