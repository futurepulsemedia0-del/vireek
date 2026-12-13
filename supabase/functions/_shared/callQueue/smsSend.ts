// Core of the Priority Call Queue one-click text (used by functions/call-queue-sms).
//
// Pure orchestration with injected dependencies so every branch is unit-testable
// without Deno, Twilio or Postgres. Guarantees:
//   * the destination must belong to a contact of THIS account (no arbitrary numbers);
//   * one idempotency key never produces two texts (retries replay the stored result);
//   * the same queue item is not texted twice within RECENT_WINDOW_MS, even from
//     two tabs or two team members;
//   * a text held by quiet hours is reported as "deferred", never as "sent";
//   * the send is audited with no phone number and no message body.

export const SMS_MAX_CHARS = 640;
export const RECENT_WINDOW_MS = 10 * 60_000;

export const FRIENDLY: Record<string, string> = {
  A2P_NOT_APPROVED: "Texting isn't enabled yet — your A2P 10DLC registration isn't approved.",
  OPTED_OUT: "This customer opted out of texts.",
  NOT_CONFIGURED: "Texting isn't configured for this account.",
  TWILIO_ERROR: "The carrier rejected this message.",
  FRAUD_BLOCKED: "This text was blocked by account safety checks.",
  QUIET_HOURS: "It's outside texting hours for this customer, so the text could not be sent now.",
  QUEUE_ERROR: "The text could not be scheduled. Try again in a moment.",
  UNKNOWN_CONTACT: "That number isn't on this account's contact list, so the text was not sent.",
  RECENTLY_TEXTED: "This contact was just texted. Check the Inbox before sending another message.",
  IN_FLIGHT: "This text is already being sent. Check the Inbox before trying again.",
  INTERNAL: "Could not send the text. Try again or use your phone’s Messages app.",
};

export interface QueueSmsInput {
  phone: string; // normalised E.164
  body: string;
  customerName: string;
  itemKey: string;
  idempotencyKey: string;
}

export type ParseResult = { ok: true; value: QueueSmsInput } | { ok: false; error: string };

const IDEM_RE = /^[A-Za-z0-9_-]{16,80}$/;
const ITEM_RE = /^[A-Za-z0-9:_.-]{3,200}$/;

/**
 * Validates the request. `itemKey` / `idempotencyKey` are optional so clients that predate them keep
 * working; for those the key is generated per request, which means no replay protection (the client
 * shipped with this change always sends both).
 */
export function parseQueueSmsInput(
  payload: unknown,
  normalize: (raw: string) => string,
  newId: () => string = () => crypto.randomUUID(),
): ParseResult {
  const p = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const body = typeof p.body === "string" ? p.body.trim() : "";
  if (!body || body.length > SMS_MAX_CHARS) return { ok: false, error: `Message must be 1–${SMS_MAX_CHARS} characters.` };

  const rawPhone = typeof p.phone === "string" ? p.phone : "";
  const digits = rawPhone.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return { ok: false, error: "A valid phone number is required." };

  const customerName =
    // eslint-disable-next-line no-control-regex
    typeof p.customerName === "string" ? p.customerName.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 120) : "";

  let idempotencyKey: string;
  if (p.idempotencyKey === undefined || p.idempotencyKey === null) {
    idempotencyKey = `legacy-${newId()}`;
  } else if (typeof p.idempotencyKey === "string" && IDEM_RE.test(p.idempotencyKey)) {
    idempotencyKey = p.idempotencyKey;
  } else {
    return { ok: false, error: "Invalid idempotency key." };
  }

  let itemKey: string;
  if (p.itemKey === undefined || p.itemKey === null) {
    itemKey = `legacy:${idempotencyKey}`.slice(0, 200);
  } else if (typeof p.itemKey === "string" && ITEM_RE.test(p.itemKey)) {
    itemKey = p.itemKey;
  } else {
    return { ok: false, error: "Invalid queue item." };
  }

  return { ok: true, value: { phone: normalize(rawPhone), body, customerName, itemKey, idempotencyKey } };
}

export type ClaimResult =
  | { kind: "claimed"; rowId: string }
  | { kind: "replay"; status: "sent" | "deferred"; sendAt: string | null }
  | { kind: "in_flight" }
  | { kind: "recent" };

export type SendLike =
  | { ok: true; sid: string; deferred?: boolean; sendAt?: string }
  | { ok: false; reason: string; detail?: string };

export interface QueueSmsDeps {
  phoneIsKnown(accountId: string, phone: string): Promise<boolean>;
  claim(a: { accountId: string; userId: string; idempotencyKey: string; itemKey: string; now: number }): Promise<ClaimResult>;
  settle(a: {
    accountId: string;
    idempotencyKey: string;
    status: "sent" | "deferred" | "failed";
    failureReason?: string;
    sendAt?: string | null;
    sid?: string | null;
  }): Promise<void>;
  send(accountId: string, phone: string, body: string, dedupeKey: string): Promise<SendLike>;
  /** Best effort: must not throw. */
  recordInbox(a: { accountId: string; phone: string; body: string; customerName: string; sid: string }): Promise<void>;
  /** Best effort: must not throw. Receives no phone number and no message body. */
  audit(a: { accountId: string; action: string; rowId: string; itemKey: string; deferred: boolean; reason?: string }): Promise<void>;
  now(): number;
}

export interface QueueSmsResponse {
  status: number;
  body: Record<string, unknown>;
}

export async function handleQueueSms(
  deps: QueueSmsDeps,
  ctx: { accountId: string; userId: string },
  input: QueueSmsInput,
): Promise<QueueSmsResponse> {
  const fail = (status: number, reason: string, extra: Record<string, unknown> = {}): QueueSmsResponse => ({
    status,
    body: { error: FRIENDLY[reason] ?? FRIENDLY.INTERNAL, reason, ...extra },
  });

  let known: boolean;
  try {
    known = await deps.phoneIsKnown(ctx.accountId, input.phone);
  } catch {
    return fail(500, "INTERNAL"); // fail closed
  }
  if (!known) return fail(403, "UNKNOWN_CONTACT");

  let claim: ClaimResult;
  try {
    claim = await deps.claim({ ...ctx, idempotencyKey: input.idempotencyKey, itemKey: input.itemKey, now: deps.now() });
  } catch {
    return fail(500, "INTERNAL");
  }
  if (claim.kind === "replay") {
    return { status: 200, body: { ok: true, duplicate: true, deferred: claim.status === "deferred", ...(claim.sendAt ? { sendAt: claim.sendAt } : {}) } };
  }
  if (claim.kind === "in_flight") return fail(409, "IN_FLIGHT");
  if (claim.kind === "recent") return fail(409, "RECENTLY_TEXTED");

  let result: SendLike;
  try {
    result = await deps.send(ctx.accountId, input.phone, input.body, `cq:${ctx.accountId}:${input.idempotencyKey}`);
  } catch {
    // Outcome unknown (the provider may have accepted it): leave the row in 'sending' so the same key can
    // never produce a second text; a different key is blocked by the recent-send guard.
    return fail(502, "INTERNAL");
  }

  if (!result.ok) {
    await deps.settle({ accountId: ctx.accountId, idempotencyKey: input.idempotencyKey, status: "failed", failureReason: result.reason.slice(0, 64) }).catch(() => {});
    await deps.audit({ accountId: ctx.accountId, action: "call_queue_sms_failed", rowId: claim.rowId, itemKey: input.itemKey, deferred: false, reason: result.reason.slice(0, 64) });
    return fail(422, result.reason, { detail: result.detail });
  }

  const deferred = result.deferred === true;
  const sendAt = deferred ? (result.sendAt ?? null) : null;
  await deps.settle({ accountId: ctx.accountId, idempotencyKey: input.idempotencyKey, status: deferred ? "deferred" : "sent", sendAt, sid: result.sid }).catch(() => {});
  await deps.recordInbox({ accountId: ctx.accountId, phone: input.phone, body: input.body, customerName: input.customerName, sid: result.sid });
  await deps.audit({ accountId: ctx.accountId, action: deferred ? "call_queue_sms_deferred" : "call_queue_sms_sent", rowId: claim.rowId, itemKey: input.itemKey, deferred });

  return { status: 200, body: { ok: true, deferred, ...(sendAt ? { sendAt } : {}) } };
}

// ---------------------------------------------------------------------------
// Supabase-backed dependencies (structural types: no import needed here).
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;
interface QueryResult<T = unknown> { data: T | null; error: { code?: string; message: string } | null }
// deno-lint-ignore no-explicit-any
type Builder = any;
export interface DbLike { from(table: string): Builder; rpc(fn: string, args?: Record<string, unknown>): Promise<QueryResult> | Builder }

const TABLE = "call_queue_sms_sends";

export async function claimSend(
  admin: DbLike,
  a: { accountId: string; userId: string; idempotencyKey: string; itemKey: string; now: number },
): Promise<ClaimResult> {
  const existing = async (): Promise<ClaimResult | null> => {
    const { data, error } = await admin
      .from(TABLE)
      .select("id,status,send_at")
      .eq("user_id", a.accountId)
      .eq("idempotency_key", a.idempotencyKey)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const row = data as Row;
    if (row.status === "sent" || row.status === "deferred") {
      return { kind: "replay", status: row.status as "sent" | "deferred", sendAt: (row.send_at as string | null) ?? null };
    }
    if (row.status === "failed") {
      // Retry after a failed attempt: re-open the SAME row. Zero rows updated means another request won.
      const { data: reopened, error: uerr } = await admin
        .from(TABLE)
        .update({ status: "sending", failure_reason: null, performed_by: a.userId, updated_at: new Date(a.now).toISOString() })
        .eq("user_id", a.accountId)
        .eq("idempotency_key", a.idempotencyKey)
        .eq("status", "failed")
        .select("id");
      if (uerr) throw new Error(uerr.message);
      const rows = (reopened ?? []) as Row[];
      return rows.length > 0 ? { kind: "claimed", rowId: String(rows[0].id) } : { kind: "in_flight" };
    }
    return { kind: "in_flight" };
  };

  const prior = await existing();
  if (prior) return prior;

  const since = new Date(a.now - RECENT_WINDOW_MS).toISOString();
  const { data: ins, error: insErr } = await admin
    .from(TABLE)
    .insert({ user_id: a.accountId, idempotency_key: a.idempotencyKey, item_key: a.itemKey, status: "sending", performed_by: a.userId })
    .select("id,created_at")
    .single();
  if (insErr) {
    if (insErr.code === "23505") {
      const raced = await existing();
      if (raced) return raced;
    }
    throw new Error(insErr.message);
  }
  const mine = ins as { id: string; created_at: string };

  // Another key for the same queue item inside the window: the earliest (created_at, id) wins, so exactly one
  // request proceeds even when two arrive together.
  const { data: others, error: oErr } = await admin
    .from(TABLE)
    .select("id,created_at")
    .eq("user_id", a.accountId)
    .eq("item_key", a.itemKey)
    .in("status", ["sending", "sent", "deferred"])
    .gte("created_at", since)
    .neq("id", mine.id);
  if (oErr) throw new Error(oErr.message);
  const earlier = ((others ?? []) as Array<{ id: string; created_at: string }>).some(
    (o) => o.created_at < mine.created_at || (o.created_at === mine.created_at && o.id < mine.id),
  );
  if (earlier) {
    await admin
      .from(TABLE)
      .update({ status: "failed", failure_reason: "RECENTLY_TEXTED", updated_at: new Date(a.now).toISOString() })
      .eq("id", mine.id);
    return { kind: "recent" };
  }
  return { kind: "claimed", rowId: mine.id };
}

export async function settleSend(
  admin: DbLike,
  a: { accountId: string; idempotencyKey: string; status: "sent" | "deferred" | "failed"; failureReason?: string; sendAt?: string | null; sid?: string | null },
  nowIso: string,
): Promise<void> {
  const { error } = await admin
    .from(TABLE)
    .update({
      status: a.status,
      failure_reason: a.failureReason ?? null,
      send_at: a.sendAt ?? null,
      provider_sid: a.sid ?? null,
      updated_at: nowIso,
    })
    .eq("user_id", a.accountId)
    .eq("idempotency_key", a.idempotencyKey);
  if (error) throw new Error(error.message);
}

/**
 * Records the message in the Unified Inbox. A conversation created here starts as read (the message is
 * outbound); an existing conversation keeps its unread flag. Never throws.
 */
export async function recordInboxMessage(
  admin: DbLike,
  a: { accountId: string; phone: string; body: string; customerName: string; sid: string },
  nowIso: string,
): Promise<void> {
  try {
    const find = async (): Promise<string | null> => {
      const { data } = await admin
        .from("sms_conversations")
        .select("id")
        .eq("user_id", a.accountId)
        .eq("customer_phone", a.phone)
        .maybeSingle();
      return (data as { id?: string } | null)?.id ?? null;
    };

    let id = await find();
    if (id) {
      await admin
        .from("sms_conversations")
        .update({ last_message_at: nowIso, ...(a.customerName ? { customer_name: a.customerName } : {}) })
        .eq("id", id);
    } else {
      const { data, error } = await admin
        .from("sms_conversations")
        .insert({
          user_id: a.accountId,
          customer_phone: a.phone,
          ...(a.customerName ? { customer_name: a.customerName } : {}),
          last_message_at: nowIso,
          unread: false,
        })
        .select("id")
        .single();
      id = error ? await find() : ((data as { id?: string } | null)?.id ?? null);
    }
    if (id) {
      await admin.from("sms_messages").insert({ conversation_id: id, direction: "outbound", body: a.body, provider_sid: a.sid });
    }
  } catch (err) {
    console.error("[call-queue-sms] inbox log failed", err instanceof Error ? err.message : err);
  }
}
