import { describe, expect, it } from 'vitest';
import { isSensitiveKey, scrubString, scrubValue, toSafeAttributes } from './redact.ts';

describe('scrubString', () => {
  it('masks bearer tokens, JWTs and provider keys', () => {
    expect(scrubString('Authorization: Bearer abcdefghijkl1234')).toContain('Bearer [redacted]');
    expect(scrubString('t=eyJhbGciOi.eyJzdWIiOiIx.c2lnbmF0dXJl')).toContain('[jwt]');
    expect(scrubString('key sk_live_abcdefgh12345678')).toContain('[key]');
  });
  it('keeps URL origin and path but drops query, fragment and credentials', () => {
    const out = scrubString('see https://user:pw@files.example.com/a/b.mp3?X-Sig=secret#frag');
    expect(out).toContain('https://files.example.com/a/b.mp3?[redacted]');
    expect(out).not.toMatch(/secret|pw|frag/);
  });
  it('masks Luhn-valid cards only, plus SSN, e-mail and phone numbers', () => {
    expect(scrubString('card 4242 4242 4242 4242')).toContain('[card]');
    expect(scrubString('order 1234 5678 9012 3456')).not.toContain('[card]');
    expect(scrubString('ssn 123-45-6789')).toContain('[ssn]');
    expect(scrubString('mail a.b@example.com')).toContain('[email]');
    expect(scrubString('call +1 (415) 555-0132 now')).toContain('[phone]');
  });
  it('truncates long text', () => {
    expect(scrubString('a'.repeat(300))).toHaveLength(201);
    expect(scrubString('a'.repeat(300), 10)).toBe('aaaaaaaaaa…');
  });
});

describe('scrubValue / toSafeAttributes', () => {
  it('drops sensitive keys by name and suffix, at any depth', () => {
    const out = scrubValue({ transcript: 'hi', nested: { customerName: 'Ann', apiKey: 'k', refresh_token: 't', ok: 'fine' } }) as Record<string, unknown>;
    expect(out.transcript).toBe('[redacted]');
    expect(out.nested).toEqual({ customerName: '[redacted]', apiKey: '[redacted]', refresh_token: '[redacted]', ok: 'fine' });
    expect(isSensitiveKey('Caller-Phone')).toBe(true);
    expect(isSensitiveKey('latencyMs')).toBe(false);
  });
  it('is bounded: depth, array length and non-finite numbers', () => {
    expect(scrubValue(Number.POSITIVE_INFINITY)).toBeNull();
    expect((scrubValue(Array.from({ length: 80 }, (_v, i) => i)) as unknown[]).length).toBe(50);
    let deep: unknown = 'leaf';
    for (let i = 0; i < 10; i++) deep = { a: deep };
    expect(JSON.stringify(scrubValue(deep))).toContain('[truncated]');
  });
  it('toSafeAttributes flattens, counts arrays and redacts sensitive keys', () => {
    const out = toSafeAttributes({ call: { turns: 4, caller_email: 'a@b.co', tags: ['x', 'y'] }, ok: true }, 'vireek');
    expect(out['vireek.call.turns']).toBe(4);
    expect(out['vireek.call.caller_email']).toBe('[redacted]');
    expect(out['vireek.call.tags.count']).toBe(2);
    expect(out['vireek.ok']).toBe(true);
  });
});
