// supabase/functions/_shared/first-call/handler.ts
// Decisions of the "Call Sarah now" flow. All I/O is injected, so every path is unit-tested without Deno.
import { DEMO_MAX_SECONDS, classifyEnded, parseDestination, type FailureCode, type SessionStatus } from './logic.ts';

export type Body = Record<string, unknown>;
export interface Reply { status: number; body: Body }
export type SessionRow = Record<string, unknown> & { id: string };
export interface OwnedSession { id: string; channel: 'phone' | 'browser'; status: SessionStatus; answered_at: string | null; vapi_call_id: string | null; ringing_at?: string | null; updated_at?: string | null }
export interface ProviderCall { status: string; endedReason: string | null }
export interface Assistant { assistantId: string; phoneNumberId: string; assistantName: string | null; industry: string | null; company: string | null }
export interface NotifyRow { id: string; user_id: string; notify_phone_e164: string; notify_attempts: number }
export type Claim = { outcome: 'claimed' | 'reused'; id: string } | { outcome: 'rate_limited'; retry_after: number };

export interface Store {
  ownerCreatedAt(ownerId: string): Promise<string | null>;
  assistant(ownerId: string): Promise<Assistant | null>;
  expireStale(ownerId: string | null): Promise<void>;
  claim(input: { ownerId: string; destHash: string; callingCode: string; last4: string; signupAt: string | null }): Promise<Claim>;
  get(id: string): Promise<SessionRow | null>;
  findOwned(id: string, ownerId: string): Promise<OwnedSession | null>;
  findWaiting(ownerId: string): Promise<string | null>;
  countBrowserSince(ownerId: string, iso: string): Promise<number>;
  insert(row: Body): Promise<SessionRow>;
  /** Returns null when the row is no longer in one of `onlyStatuses`. Throws on database errors. */
  update(id: string, patch: Body, onlyStatuses?: SessionStatus[]): Promise<SessionRow | null>;
  listNotify(limit: number): Promise<NotifyRow[]>;
  claimNotify(id: string, attempts: number): Promise<boolean>;
}

export interface Deps {
  store: Store;
  allowedCodes: readonly string[];
  /** Kill switch or missing provider key: phone calls are off, the browser path keeps working. */
  phoneEnabled: boolean;
  gate(ownerId: string, e164: string, source: string): Promise<
    | { ok: true; e164: string; maxSeconds: number | null }
    | { ok: false; status: number; body: Body; retryable: boolean }>;
  hashDestination(e164: string): Promise<string>;
  placeCall(input: { ownerId: string; to: string; maxSeconds: number; assistant: Assistant }): Promise<
    { ok: true; callId: string } | { ok: false; failure: FailureCode }>;
  hangUp(callId: string): Promise<boolean>;
  fetchCall(callId: string): Promise<ProviderCall | null>;
  sendReadySms(e164: string): Promise<boolean>;
  now?: () => number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const BROWSER_PER_HOUR = 30;
export const NOTIFY_MAX_ATTEMPTS = 3;
const NOTIFY_CLEARED = { notify_when_ready: false, notify_phone_e164: null };

const ok = (body: Body): Reply => ({ status: 200, body });
const err = (status: number, error: string, extra: Body = {}): Reply => ({ status, body: { error, ...extra } });
const nowMs = (d: Deps) => (d.now ?? Date.now)();
const stamp = (d: Deps) => new Date(nowMs(d)).toISOString();

export async function start(d: Deps, ownerId: string, body: Body): Promise<Reply> {
  const signupAt = await d.store.ownerCreatedAt(ownerId);

  if (body.channel === 'browser') {
    if ((await d.store.countBrowserSince(ownerId, new Date(nowMs(d) - 3_600_000).toISOString())) >= BROWSER_PER_HOUR) {
      return err(429, 'rate_limited', { retry_after_seconds: 3600 });
    }
    return ok({ session: await d.store.insert({ user_id: ownerId, channel: 'browser', status: 'created', signup_at: signupAt }) });
  }

  const dest = parseDestination(String(body.phone ?? ''), d.allowedCodes);
  if (!dest.ok) return err(422, dest.code, { hint: dest.hint });
  const base = { user_id: ownerId, channel: 'phone', signup_at: signupAt, phone_calling_code: dest.callingCode, phone_last4: dest.last4 };

  if (!d.phoneEnabled) {
    return ok({ session: await d.store.insert({ ...base, status: 'failed', failure_code: 'not_configured', completed_at: stamp(d) }) });
  }

  const assistant = await d.store.assistant(ownerId);
  if (!assistant) {
    const optIn = body.notify_when_ready === true;
    const parked = { failure_code: 'number_pending', phone_calling_code: dest.callingCode, phone_last4: dest.last4,
      notify_when_ready: optIn, notify_phone_e164: optIn ? dest.e164 : null, notify_attempts: 0, notified_at: null };
    const existing = await d.store.findWaiting(ownerId);
    const session = existing
      ? await d.store.update(existing, { ...parked, requested_at: stamp(d) }, ['waiting_for_number'])
      : null;
    return ok({ session: session ?? (await d.store.insert({ ...base, ...parked, status: 'waiting_for_number' })) });
  }

  const gate = await d.gate(ownerId, dest.e164, 'first-call-start');
  if (!gate.ok) return { status: gate.status, body: gate.body };

  const claim = await d.store.claim({
    ownerId, destHash: await d.hashDestination(gate.e164), callingCode: dest.callingCode, last4: dest.last4, signupAt,
  });
  if (claim.outcome === 'rate_limited') return err(429, 'rate_limited', { retry_after_seconds: claim.retry_after });
  if (claim.outcome === 'reused') return ok({ session: await d.store.get(claim.id), reused: true });

  const fail = async (failure: FailureCode) => ok({
    session: (await d.store.update(claim.id, { status: 'failed', failure_code: failure, completed_at: stamp(d) }, ['created']))
      ?? (await d.store.get(claim.id)),
  });

  const placed = await d.placeCall({
    ownerId, to: gate.e164, assistant, maxSeconds: Math.min(gate.maxSeconds ?? DEMO_MAX_SECONDS, DEMO_MAX_SECONDS),
  }).catch((): { ok: false; failure: FailureCode } => ({ ok: false, failure: 'carrier_error' }));
  if (!placed.ok) return fail(placed.failure);

  let session: SessionRow | null;
  try {
    session = await d.store.update(claim.id, { vapi_call_id: placed.callId }, ['created', 'ringing', 'in_call']);
  } catch {
    await d.hangUp(placed.callId); // an untracked call must not keep running
    return fail('provider_error');
  }
  if (!session) {
    // Cancelled while the provider was still creating the call.
    await d.hangUp(placed.callId);
    session = await d.store.get(claim.id);
  }
  return ok({ session });
}

export async function cancel(d: Deps, ownerId: string, body: Body): Promise<Reply> {
  const id = String(body.session_id ?? '');
  if (!UUID.test(id)) return err(400, 'bad_request');
  const s = await d.store.findOwned(id, ownerId);
  if (!s) return ok({ session: null });

  if (s.status === 'in_call') {
    // Hang up only: the provider's end-of-call event records the real outcome.
    const hungUp = s.vapi_call_id ? await d.hangUp(s.vapi_call_id) : false;
    return ok({ session: await d.store.get(id), hung_up: hungUp });
  }
  const session = await d.store.update(
    id, { status: 'canceled', failure_code: 'canceled', completed_at: stamp(d), ...NOTIFY_CLEARED },
    ['created', 'ringing', 'waiting_for_number'],
  );
  const hungUp = session && s.vapi_call_id ? await d.hangUp(s.vapi_call_id) : undefined;
  return ok({ session, ...(hungUp === undefined ? {} : { hung_up: hungUp }) });
}

/** The browser talks to the provider directly, so it reports its own connect and hang-up. */
export async function browserEvent(d: Deps, ownerId: string, body: Body): Promise<Reply> {
  const id = String(body.session_id ?? '');
  const event = body.event;
  if (!UUID.test(id) || (event !== 'answered' && event !== 'ended')) return err(400, 'bad_request');
  const s = await d.store.findOwned(id, ownerId);
  if (!s || s.channel !== 'browser') return ok({ session: null });

  if (event === 'answered') {
    return ok({ session: await d.store.update(id, { status: 'in_call', answered_at: stamp(d) }, ['created']) });
  }
  const patch = s.answered_at
    ? { status: 'completed', completed_at: stamp(d) }
    : { status: 'canceled', failure_code: 'canceled', completed_at: stamp(d) };
  return ok({ session: await d.store.update(id, patch, ['created', 'in_call']) });
}

export const REFRESH_MIN_MS = 4000;
const IN_FLIGHT: SessionStatus[] = ['created', 'ringing', 'in_call'];
/** Provider end reasons that can only happen after someone picked up. */
const ANSWERED_REASONS = /^(customer-ended-call|assistant-ended-call|assistant-said-end-call-phrase|exceeded-max-duration|silence-timed-out)/;

export function providerPatch(s: OwnedSession, call: ProviderCall, at: string): Body {
  if (call.status === 'ringing' && s.status === 'created') return { status: 'ringing', ringing_at: at };
  if (call.status === 'in-progress' && s.status !== 'in_call') {
    return { status: 'in_call', ringing_at: s.ringing_at ?? at, answered_at: s.answered_at ?? at };
  }
  if (call.status !== 'ended') return {};
  const answered = !!s.answered_at || ANSWERED_REASONS.test(call.endedReason ?? '');
  const end = classifyEnded(call.endedReason, answered);
  return { status: end.status, failure_code: end.failure, completed_at: at,
    ...(end.status === 'completed' && !s.answered_at ? { answered_at: at } : {}) };
}

/** Safety net for lost or delayed webhooks: ask the provider what the call is doing. */
export async function refresh(d: Deps, ownerId: string, body: Body): Promise<Reply> {
  const id = String(body.session_id ?? '');
  if (!UUID.test(id)) return err(400, 'bad_request');
  const s = await d.store.findOwned(id, ownerId);
  if (!s) return ok({ session: null });
  const recent = !!s.updated_at && nowMs(d) - Date.parse(s.updated_at) < REFRESH_MIN_MS;
  if (s.channel !== 'phone' || !s.vapi_call_id || !IN_FLIGHT.includes(s.status) || recent) {
    return ok({ session: await d.store.get(id) });
  }
  const call = await d.fetchCall(s.vapi_call_id).catch(() => null);
  // An empty patch still stamps updated_at, which is the server-side throttle.
  const patch = call ? providerPatch(s, call, stamp(d)) : {};
  return ok({ session: (await d.store.update(id, patch, IN_FLIGHT)) ?? (await d.store.get(id)) });
}

/** Cron: expire stuck sessions, then text opted-in owners whose number went live. */
export async function sweep(d: Deps): Promise<Reply> {
  await d.store.expireStale(null);
  let sent = 0;
  let failed = 0;
  for (const r of await d.store.listNotify(50)) {
    try {
      if (!(await d.store.assistant(r.user_id))) continue;
      // Claim first, send second: overlapping sweeps can never text twice.
      const attempt = r.notify_attempts + 1;
      if (!(await d.store.claimNotify(r.id, attempt))) continue;
      const done = { ...NOTIFY_CLEARED, status: 'canceled', completed_at: stamp(d) };

      const gate = await d.gate(r.user_id, r.notify_phone_e164, 'first-call-start-sweep');
      const delivered = gate.ok && (await d.sendReadySms(gate.e164).catch(() => false));
      if (delivered) {
        sent++;
        await d.store.update(r.id, done);
      } else if (attempt >= NOTIFY_MAX_ATTEMPTS || (!gate.ok && !gate.retryable)) {
        failed++;
        await d.store.update(r.id, done);
      } else {
        await d.store.update(r.id, { notified_at: null });
      }
    } catch {
      failed++; // one bad row must not stop the others
    }
  }
  return ok({ sent, failed });
}
