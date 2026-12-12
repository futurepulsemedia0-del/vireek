import { describe, expect, it, vi } from 'vitest';
import { clampVoiceSeconds, demoErrorKey, requestDemoVoiceSession, retryMinutes } from './demoClient';

const resp = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
const base = { baseUrl: 'https://x.test', anonKey: 'anon' };

describe('demoErrorKey', () => {
  it('maps known codes and never exposes raw text for unknown ones', () => {
    expect(demoErrorKey('rate_limited')).toBe('errors.rate_limited');
    expect(demoErrorKey('ai_unavailable')).toBe('errors.network');
    expect(demoErrorKey(undefined)).toBe('errors.network');
    expect(demoErrorKey('weird')).toBe('errors.generic');
  });
});
describe('retryMinutes / clampVoiceSeconds', () => {
  it('rounds up and bounds', () => {
    expect(retryMinutes(61)).toBe(2);
    expect(retryMinutes(0)).toBe(1);
    expect(retryMinutes(undefined)).toBe(1);
    expect(clampVoiceSeconds(9999)).toBe(300);
    expect(clampVoiceSeconds(1)).toBe(30);
    expect(clampVoiceSeconds('x')).toBe(120);
  });
});
describe('requestDemoVoiceSession', () => {
  it('returns the server-chosen duration on success and sends anon auth headers', async () => {
    const f = vi.fn(() => resp(200, { ok: true, max_duration_seconds: 90 }));
    expect(await requestDemoVoiceSession({ ...base, fetchImpl: f as unknown as typeof fetch })).toEqual({ ok: true, maxDurationSeconds: 90 });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://x.test/functions/v1/demo-voice-gate');
    expect((init.headers as Record<string, string>).apikey).toBe('anon');
  });
  it('surfaces code and retry_after on rejection', async () => {
    const f = vi.fn(() => resp(429, { error: 'x', code: 'rate_limited', retry_after: 90 }));
    expect(await requestDemoVoiceSession({ ...base, fetchImpl: f as unknown as typeof fetch })).toEqual({ ok: false, code: 'rate_limited', retryAfterSeconds: 90 });
  });
  it('fails closed on network error, bad JSON, or ok:false bodies', async () => {
    const boom = vi.fn(() => Promise.reject(new Error('net')));
    expect(await requestDemoVoiceSession({ ...base, fetchImpl: boom as unknown as typeof fetch })).toMatchObject({ ok: false, code: 'unavailable' });
    const html = vi.fn(() => Promise.resolve(new Response('<html>', { status: 200 })));
    expect(await requestDemoVoiceSession({ ...base, fetchImpl: html as unknown as typeof fetch })).toMatchObject({ ok: false });
    const odd = vi.fn(() => resp(200, { ok: false }));
    expect(await requestDemoVoiceSession({ ...base, fetchImpl: odd as unknown as typeof fetch })).toMatchObject({ ok: false });
  });
});
