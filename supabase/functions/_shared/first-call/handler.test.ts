// supabase/functions/_shared/first-call/handler.test.ts
import { describe, expect, it, vi } from 'vitest';
import { browserEvent, cancel, providerPatch, refresh, start, sweep, type Deps, type Store } from './handler';
import { DEMO_MAX_SECONDS, parseDestination } from './logic';

const ID = '11111111-1111-4111-8111-111111111111';
const ASSISTANT = { assistantId: 'a', phoneNumberId: 'p', assistantName: 'Sarah', industry: 'hvac', company: 'Acme' };

function setup(store: Partial<Store> = {}, deps: Partial<Deps> = {}) {
  const s: Store = {
    ownerCreatedAt: vi.fn(async () => null),
    assistant: vi.fn(async () => ASSISTANT),
    expireStale: vi.fn(async () => undefined),
    claim: vi.fn(async () => ({ outcome: 'claimed' as const, id: ID })),
    get: vi.fn(async () => ({ id: ID })),
    findOwned: vi.fn(async () => null),
    findWaiting: vi.fn(async () => null),
    countBrowserSince: vi.fn(async () => 0),
    insert: vi.fn(async (row) => ({ id: ID, ...row })),
    update: vi.fn(async (id, patch) => ({ id, ...patch })),
    listNotify: vi.fn(async () => []),
    claimNotify: vi.fn(async () => true),
    ...store,
  };
  const d: Deps = {
    store: s,
    allowedCodes: ['1', '44'],
    phoneEnabled: true,
    gate: vi.fn(async (_o, e164) => ({ ok: true as const, e164, maxSeconds: 3600 })),
    hashDestination: vi.fn(async () => 'h'),
    placeCall: vi.fn(async () => ({ ok: true as const, callId: 'v1' })),
    hangUp: vi.fn(async () => true),
    sendReadySms: vi.fn(async () => true),
    fetchCall: vi.fn(async () => ({ status: 'in-progress', endedReason: null })),
    ...deps,
  };
  return { s, d };
}
const ring = { channel: 'phone', phone: '5125550123' };

describe('start', () => {
  it('dials once and caps the demo duration', async () => {
    const { d } = setup();
    expect((await start(d, 'o', ring)).body.session).toMatchObject({ vapi_call_id: 'v1' });
    expect(d.placeCall).toHaveBeenCalledWith(expect.objectContaining({ to: '+15125550123', maxSeconds: DEMO_MAX_SECONDS }));
  });
  it('never dials for the loser of a double click', async () => {
    const { d } = setup({ claim: vi.fn(async () => ({ outcome: 'reused' as const, id: ID })) });
    expect((await start(d, 'o', ring)).body.reused).toBe(true);
    expect(d.placeCall).not.toHaveBeenCalled();
  });
  it('returns 429 without dialling when limited', async () => {
    const { d } = setup({ claim: vi.fn(async () => ({ outcome: 'rate_limited' as const, retry_after: 3600 })) });
    expect(await start(d, 'o', ring)).toEqual({ status: 429, body: { error: 'rate_limited', retry_after_seconds: 3600 } });
    expect(d.placeCall).not.toHaveBeenCalled();
  });
  it('rejects bad numbers before any gate or write', async () => {
    const { d, s } = setup();
    expect((await start(d, 'o', { phone: '+1 900 555 0123' })).status).toBe(422);
    expect(d.gate).not.toHaveBeenCalled();
    expect(s.insert).not.toHaveBeenCalled();
  });
  it('honours a fraud block and the kill switch', async () => {
    const blocked = setup({}, { gate: vi.fn(async () => ({ ok: false as const, status: 403, body: { error: 'X' }, retryable: false })) });
    expect((await start(blocked.d, 'o', ring)).status).toBe(403);
    expect(blocked.s.claim).not.toHaveBeenCalled();
    const off = setup({}, { phoneEnabled: false });
    expect((await start(off.d, 'o', ring)).body.session).toMatchObject({ failure_code: 'not_configured' });
    expect(off.d.placeCall).not.toHaveBeenCalled();
  });
  it('stores the number only with opt-in while parked', async () => {
    const { d, s } = setup({ assistant: vi.fn(async () => null) });
    await start(d, 'o', ring);
    expect(s.insert).toHaveBeenCalledWith(expect.objectContaining({ status: 'waiting_for_number', notify_phone_e164: null }));
  });
  it('hangs up when cancelled during provider creation', async () => {
    const { d } = setup({ update: vi.fn(async () => null) });
    await start(d, 'o', ring);
    expect(d.hangUp).toHaveBeenCalledWith('v1');
  });
  it('hangs up when the call id cannot be saved', async () => {
    const update = vi.fn().mockRejectedValueOnce(new Error('db')).mockResolvedValue({ id: ID });
    const { d } = setup({ update });
    await start(d, 'o', ring);
    expect(d.hangUp).toHaveBeenCalledWith('v1');
    expect(update).toHaveBeenLastCalledWith(ID, expect.objectContaining({ failure_code: 'provider_error' }), ['created']);
  });
  it('records a thrown provider error', async () => {
    const { d } = setup({}, { placeCall: vi.fn(async () => { throw new Error('timeout'); }) });
    expect((await start(d, 'o', ring)).body.session).toMatchObject({ status: 'failed', failure_code: 'carrier_error' });
  });
});

describe('cancel and browser events', () => {
  const owned = (o: object) => vi.fn(async () => ({ id: ID, channel: 'phone' as const, status: 'ringing' as const, answered_at: null, vapi_call_id: 'v1', ...o }));
  it('stops a ringing phone', async () => {
    const { d } = setup({ findOwned: owned({}) });
    expect((await cancel(d, 'o', { session_id: ID })).body.hung_up).toBe(true);
  });
  it('hangs up an answered call without overwriting its outcome', async () => {
    const { d, s } = setup({ findOwned: owned({ status: 'in_call' }) });
    await cancel(d, 'o', { session_id: ID });
    expect(d.hangUp).toHaveBeenCalled();
    expect(s.update).not.toHaveBeenCalled();
  });
  it('ignores another account’s session', async () => {
    const { d, s } = setup();
    expect((await cancel(d, 'o', { session_id: ID })).body.session).toBeNull();
    expect(s.update).not.toHaveBeenCalled();
    expect(d.hangUp).not.toHaveBeenCalled();
  });
  it('cannot forge a phone call as answered', async () => {
    const { d, s } = setup({ findOwned: owned({}) });
    await browserEvent(d, 'o', { session_id: ID, event: 'answered' });
    expect(s.update).not.toHaveBeenCalled();
  });
  it('completes an answered browser call', async () => {
    const { d, s } = setup({ findOwned: owned({ channel: 'browser', status: 'in_call', answered_at: 'x' }) });
    await browserEvent(d, 'o', { session_id: ID, event: 'ended' });
    expect(s.update).toHaveBeenCalledWith(ID, expect.objectContaining({ status: 'completed' }), ['created', 'in_call']);
  });
});

describe('sweep', () => {
  const row = { id: ID, user_id: 'o', notify_phone_e164: '+15125550123', notify_attempts: 0 };
  it('texts once and erases the number', async () => {
    const { d, s } = setup({ listNotify: vi.fn(async () => [row]) });
    expect((await sweep(d)).body.sent).toBe(1);
    expect(s.update).toHaveBeenCalledWith(ID, expect.objectContaining({ notify_phone_e164: null }));
  });
  it('retries, then gives up and erases', async () => {
    const first = setup({ listNotify: vi.fn(async () => [row]) }, { sendReadySms: vi.fn(async () => false) });
    await sweep(first.d);
    expect(first.s.update).toHaveBeenCalledWith(ID, { notified_at: null });
    const last = setup({ listNotify: vi.fn(async () => [{ ...row, notify_attempts: 2 }]) }, { sendReadySms: vi.fn(async () => false) });
    await sweep(last.d);
    expect(last.s.update).toHaveBeenCalledWith(ID, expect.objectContaining({ notify_phone_e164: null }));
  });
});

describe('localised digits', () => {
  it('reads Persian, Arabic and full-width digits', () => {
    for (const raw of ['۵۱۲۵۵۵۰۱۲۳', '٥١٢٥٥٥٠١٢٣', '５１２５５５０１２３']) {
      expect(parseDestination(raw)).toMatchObject({ ok: true, e164: '+15125550123' });
    }
  });
});

describe('provider refresh (lost webhooks)', () => {
  const s = { id: ID, channel: 'phone' as const, status: 'ringing' as const, answered_at: null, vapi_call_id: 'v1' };
  it('advances an answered call', async () => {
    const { d, s: store } = setup({ findOwned: vi.fn(async () => s) });
    await refresh(d, 'o', { session_id: ID });
    expect(store.update).toHaveBeenCalledWith(ID, expect.objectContaining({ status: 'in_call' }), ['created', 'ringing', 'in_call']);
  });
  it('throttles the provider lookup', async () => {
    const { d } = setup({ findOwned: vi.fn(async () => ({ ...s, updated_at: new Date().toISOString() })) });
    await refresh(d, 'o', { session_id: ID });
    expect(d.fetchCall).not.toHaveBeenCalled();
  });
  it('maps end reasons', () => {
    const end = (r: string) => providerPatch(s, { status: 'ended', endedReason: r }, 't');
    expect(end('customer-did-not-answer')).toMatchObject({ status: 'no_answer' });
    expect(end('voicemail')).toMatchObject({ status: 'voicemail' });
    expect(end('customer-ended-call')).toMatchObject({ status: 'completed', answered_at: 't' });
    expect(end('twilio-failed-to-connect-call')).toMatchObject({ failure_code: 'carrier_error' });
  });
});
