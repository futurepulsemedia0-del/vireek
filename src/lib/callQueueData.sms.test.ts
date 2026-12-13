import { beforeEach, describe, expect, it, vi } from 'vitest';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke }, from: vi.fn(), rpc: vi.fn() } }));
vi.mock('@/lib/nextBestActions', () => ({ fetchTodayActions: vi.fn() }));

import { QueueSmsError, newSendKey, releaseSendKey, sendKeyFor, sendQueueSms } from './callQueueData';

beforeEach(() => invoke.mockReset());

describe('sendQueueSms', () => {
  it('sends E.164 phone, itemKey and idempotencyKey and returns a plain result', async () => {
    invoke.mockResolvedValue({ data: { ok: true, deferred: false }, error: null });
    const r = await sendQueueSms('(555) 010-2030', 'hi', 'Sam', 'quote_followup:quotes:1', 'k-0000000000000001');
    expect(r).toEqual({ deferred: false, sendAt: null });
    expect(invoke).toHaveBeenCalledWith('call-queue-sms', {
      body: { phone: '+15550102030', body: 'hi', customerName: 'Sam', itemKey: 'quote_followup:quotes:1', idempotencyKey: 'k-0000000000000001' },
    });
  });

  it('omits the keys when the caller does not pass them (legacy call shape)', async () => {
    invoke.mockResolvedValue({ data: { ok: true }, error: null });
    await sendQueueSms('5550102030', 'hi', 'Sam');
    const arg = invoke.mock.calls[0][1].body;
    expect(arg).not.toHaveProperty('itemKey');
    expect(arg).not.toHaveProperty('idempotencyKey');
  });

  it('AC1: surfaces a deferred send with its time', async () => {
    invoke.mockResolvedValue({ data: { ok: true, deferred: true, sendAt: '2029-01-02T15:00:00Z' }, error: null });
    expect(await sendQueueSms('5550102030', 'hi', 'Sam')).toEqual({ deferred: true, sendAt: '2029-01-02T15:00:00Z' });
  });

  it('a duplicate replay is a success, not an error', async () => {
    invoke.mockResolvedValue({ data: { ok: true, duplicate: true, deferred: false }, error: null });
    expect(await sendQueueSms('5550102030', 'hi', 'Sam')).toEqual({ deferred: false, sendAt: null });
  });

  it('throws the server message from a JSON error body (e.g. 403 unknown contact)', async () => {
    const res = new Response(JSON.stringify({ error: "That number isn't on this account's contact list, so the text was not sent." }), { status: 403 });
    invoke.mockResolvedValue({ data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { context: res }) });
    await expect(sendQueueSms('5550102030', 'hi', 'Sam')).rejects.toThrow("contact list");
  });

  it('keeps the server reason code on the error so the UI can translate it', async () => {
    const res = new Response(JSON.stringify({ error: 'This customer opted out of texts.', reason: 'OPTED_OUT' }), { status: 422 });
    invoke.mockResolvedValue({ data: null, error: Object.assign(new Error('non-2xx'), { context: res }) });
    const err = await sendQueueSms('5550102030', 'hi', 'Sam').catch((e) => e);
    expect(err).toBeInstanceOf(QueueSmsError);
    expect(err.reason).toBe('OPTED_OUT');
  });

  it('falls back to a generic message when the error has no body', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('boom') });
    await expect(sendQueueSms('5550102030', 'hi', 'Sam')).rejects.toThrow('Could not send the text');
  });

  it('throws data.error when the function answers 200 with an error field', async () => {
    invoke.mockResolvedValue({ data: { error: 'nope' }, error: null });
    await expect(sendQueueSms('5550102030', 'hi', 'Sam')).rejects.toThrow('nope');
  });
});

describe('newSendKey', () => {
  it('matches the server format (16-80 chars of [A-Za-z0-9_-]) and is unique', () => {
    const keys = new Set(Array.from({ length: 50 }, () => newSendKey()));
    expect(keys.size).toBe(50);
    for (const k of keys) expect(k).toMatch(/^[A-Za-z0-9_-]{16,80}$/);
  });
  it('fallback path (no crypto.randomUUID) still matches', () => {
    const orig = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true });
    try {
      expect(newSendKey()).toMatch(/^[A-Za-z0-9_-]{16,80}$/);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: orig, configurable: true });
    }
  });
});

describe('sendKeyFor / releaseSendKey', () => {
  it('returns the same key for the same item inside 10 minutes', () => {
    const t0 = 1_700_000_000_000;
    const a = sendKeyFor('item-a:x:1', t0);
    expect(sendKeyFor('item-a:x:1', t0 + 9 * 60_000)).toBe(a);
    releaseSendKey('item-a:x:1');
  });
  it('rotates after 10 minutes so a later send is never swallowed as a replay', () => {
    const t0 = 1_700_000_000_000;
    const a = sendKeyFor('item-b:x:1', t0);
    expect(sendKeyFor('item-b:x:1', t0 + 10 * 60_000)).not.toBe(a);
    releaseSendKey('item-b:x:1');
  });
  it('different items get different keys; release forces a new key', () => {
    const t0 = 1_700_000_000_000;
    const a = sendKeyFor('item-c:x:1', t0);
    expect(sendKeyFor('item-d:x:1', t0)).not.toBe(a);
    releaseSendKey('item-c:x:1');
    expect(sendKeyFor('item-c:x:1', t0 + 1)).not.toBe(a);
    releaseSendKey('item-c:x:1');
    releaseSendKey('item-d:x:1');
  });
});
