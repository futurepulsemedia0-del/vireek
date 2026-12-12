import { describe, it, expect } from 'vitest';
import { claimedByOther, isAllowedControlUrl, toE164, transferBodySchema } from './transferLogic.ts';

const ID = '3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b';
const ID2 = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

describe('transferBodySchema', () => {
  it('accepts forwarding and team_member targets', () => {
    expect(transferBodySchema.safeParse({ call_id: ID, target: { type: 'forwarding' } }).success).toBe(true);
    const r = transferBodySchema.safeParse({ call_id: ID, target: { type: 'team_member', id: ID2 } });
    expect(r.success && r.data.target).toEqual({ type: 'team_member', id: ID2 });
  });
  it('rejects raw numbers, extra keys, bad ids and non-objects', () => {
    expect(transferBodySchema.safeParse({ call_id: ID, target: { type: 'forwarding', number: '+15550001111' } }).success).toBe(false);
    expect(transferBodySchema.safeParse({ call_id: ID, target: { type: 'number', number: '+15550001111' } }).success).toBe(false);
    expect(transferBodySchema.safeParse({ call_id: ID, target: { type: 'team_member', id: 'x' } }).success).toBe(false);
    expect(transferBodySchema.safeParse({ call_id: 'nope', target: { type: 'forwarding' } }).success).toBe(false);
    expect(transferBodySchema.safeParse({ call_id: ID, target: { type: 'forwarding' }, number: '+1' }).success).toBe(false);
    expect(transferBodySchema.safeParse(null).success).toBe(false);
    expect(transferBodySchema.safeParse([]).success).toBe(false);
  });
});

describe('toE164', () => {
  it('rejects NANP numbers whose area code starts with 0 or 1', () => {
    expect(toE164('(055) 010-2030')).toBeNull();
    expect(toE164('(155) 010-2030')).toBeNull();
  });
  it('accepts valid NANP shapes', () => {
    expect(toE164('(415) 555-2671')).toBe('+14155552671');
    expect(toE164('1 415 555 2671')).toBe('+14155552671');
    expect(toE164('+442071838750')).toBe('+442071838750');
  });
  it('rejects short, empty and malformed input', () => {
    expect(toE164('911')).toBeNull();
    expect(toE164('')).toBeNull();
    expect(toE164(null)).toBeNull();
    expect(toE164('+0123456789')).toBeNull();
    expect(toE164('0115550102030')).toBeNull();
  });
});

describe('isAllowedControlUrl', () => {
  it('allows https hosts under the provider domain', () => {
    expect(isAllowedControlUrl('https://phone-call-websocket.example.vapi.ai/abc/control')).toBe(true);
  });
  it('rejects http, IPs, ports, credentials, lookalikes and junk', () => {
    for (const u of ['http://x.vapi.ai/c', 'https://127.0.0.1/c', 'https://x.vapi.ai:8443/c', 'https://a:b@x.vapi.ai/c',
      'https://vapi.ai.evil.com/c', 'https://evilvapi.ai/c', 'https://[::1]/c', 'not a url', '', null, 5]) {
      expect(isAllowedControlUrl(u)).toBe(false);
    }
  });
});

describe('claimedByOther', () => {
  const now = Date.parse('2026-12-12T10:00:00Z');
  it('only an unexpired claim by someone else blocks', () => {
    expect(claimedByOther(null, 'me', now)).toBe(false);
    expect(claimedByOther({ claimed_by: 'me', expires_at: '2026-12-12T10:01:00Z' }, 'me', now)).toBe(false);
    expect(claimedByOther({ claimed_by: 'x', expires_at: '2026-12-12T09:59:00Z' }, 'me', now)).toBe(false);
    expect(claimedByOther({ claimed_by: 'x', expires_at: '2026-12-12T10:01:00Z' }, 'me', now)).toBe(true);
    expect(claimedByOther({ claimed_by: 'x', expires_at: 'garbage' }, 'me', now)).toBe(false);
  });
});
