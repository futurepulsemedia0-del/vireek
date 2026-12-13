import { describe, expect, it, vi } from "vitest";
import {
  FRIENDLY,
  RECENT_WINDOW_MS,
  claimSend,
  handleQueueSms,
  parseQueueSmsInput,
  recordInboxMessage,
  settleSend,
  type ClaimResult,
  type DbLike,
  type QueueSmsDeps,
  type QueueSmsInput,
  type SendLike,
} from "./smsSend.ts";

// ---------------------------------------------------------------- in-memory db
type Row = Record<string, unknown>;

function makeDb(seed: Record<string, Row[]> = {}, opts: { failInsertOnce?: string } = {}) {
  const tables: Record<string, Row[]> = { ...seed };
  let idSeq = 0;
  let tick = 0;
  let failInsert = opts.failInsertOnce;
  const t = (n: string) => (tables[n] ??= []);

  function builder(table: string) {
    let op: "select" | "insert" | "update" = "select";
    let payload: Row = {};
    const filters: Array<(r: Row) => boolean> = [];
    let single: "single" | "maybe" | null = null;
    let returning = false;

    const run = () => {
      if (op === "insert") {
        if (failInsert === table) { failInsert = undefined; return { data: null, error: { code: "XX000", message: "boom" } }; }
        const unique = table === "call_queue_sms_sends"
          ? t(table).some((r) => r.user_id === payload.user_id && r.idempotency_key === payload.idempotency_key)
          : table === "sms_conversations"
            ? t(table).some((r) => r.user_id === payload.user_id && r.customer_phone === payload.customer_phone)
            : false;
        if (unique) return { data: null, error: { code: "23505", message: "duplicate" } };
        const row = { id: `id-${String(++idSeq).padStart(4, "0")}`, created_at: new Date(1_700_000_000_000 + ++tick).toISOString(), ...payload };
        t(table).push(row);
        return { data: single ? row : [row], error: null };
      }
      const hit = t(table).filter((r) => filters.every((f) => f(r)));
      if (op === "update") {
        for (const r of hit) Object.assign(r, payload);
        return { data: returning ? hit.map((r) => ({ id: r.id })) : null, error: null };
      }
      if (single === "single") return hit.length ? { data: hit[0], error: null } : { data: null, error: { message: "no rows" } };
      if (single === "maybe") return { data: hit[0] ?? null, error: null };
      return { data: hit, error: null };
    };

    const b: Record<string, unknown> = {
      select: () => { if (op !== "select") returning = true; return b; },
      insert: (p: Row) => { op = "insert"; payload = p; return b; },
      update: (p: Row) => { op = "update"; payload = p; return b; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return b; },
      neq: (c: string, v: unknown) => { filters.push((r) => r[c] !== v); return b; },
      in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return b; },
      gte: (c: string, v: string) => { filters.push((r) => String(r[c]) >= v); return b; },
      single: () => { single = "single"; return b; },
      maybeSingle: () => { single = "maybe"; return b; },
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
    };
    return b;
  }
  const db = { from: (n: string) => builder(n), rpc: () => Promise.resolve({ data: null, error: null }) } as unknown as DbLike;
  return { db, tables };
}

const norm = (s: string) => `+1${s.replace(/\D/g, "").slice(-10)}`;
const GOOD = {
  phone: "(555) 010-2030",
  body: "Hi Sam, this is Acme.",
  customerName: "Sam",
  itemKey: "quote_followup:quotes:7b1d",
  idempotencyKey: "0123456789abcdef-key",
};

// ---------------------------------------------------------------- parse
describe("parseQueueSmsInput", () => {
  it("accepts a valid request and normalises the phone", () => {
    const r = parseQueueSmsInput(GOOD, norm);
    expect(r).toEqual({ ok: true, value: { phone: "+15550102030", body: "Hi Sam, this is Acme.", customerName: "Sam", itemKey: GOOD.itemKey, idempotencyKey: GOOD.idempotencyKey } });
  });
  it.each([
    [{ ...GOOD, body: "" }],
    [{ ...GOOD, body: "x".repeat(641) }],
    [{ ...GOOD, body: 5 }],
    [{ ...GOOD, phone: "123" }],
    [{ ...GOOD, phone: "1".repeat(16) }],
    [{ ...GOOD, phone: undefined }],
    [{ ...GOOD, idempotencyKey: "short" }],
    [{ ...GOOD, idempotencyKey: "bad key with spaces!!!" }],
    [{ ...GOOD, idempotencyKey: 12345 }],
    [{ ...GOOD, itemKey: "a b" }],
    [{ ...GOOD, itemKey: "x'; drop" }],
    [null],
    ["str"],
  ])("rejects %j", (payload) => {
    expect(parseQueueSmsInput(payload, norm).ok).toBe(false);
  });
  it("accepts exactly 640 characters", () => {
    expect(parseQueueSmsInput({ ...GOOD, body: "x".repeat(640) }, norm).ok).toBe(true);
  });
  it("strips control characters and caps the name", () => {
    const r = parseQueueSmsInput({ ...GOOD, customerName: `A\u0000\nB${"z".repeat(200)}` }, norm);
    expect(r.ok && r.value.customerName.length).toBe(120);
    expect(r.ok && /[\u0000-\u001f]/.test(r.value.customerName)).toBe(false);
  });
  it("legacy clients (no keys) get generated keys", () => {
    const { idempotencyKey, itemKey, ...legacy } = GOOD;
    void idempotencyKey; void itemKey;
    const r = parseQueueSmsInput(legacy, norm, () => "fixed-uuid-0000-1111-2222");
    expect(r.ok && r.value.idempotencyKey).toBe("legacy-fixed-uuid-0000-1111-2222");
    expect(r.ok && r.value.itemKey).toBe("legacy:legacy-fixed-uuid-0000-1111-2222");
  });
  it("generated legacy keys satisfy the DB length check (16-80)", () => {
    const r = parseQueueSmsInput({ phone: GOOD.phone, body: "hi" }, norm);
    expect(r.ok && r.value.idempotencyKey.length).toBeGreaterThanOrEqual(16);
    expect(r.ok && r.value.idempotencyKey.length).toBeLessThanOrEqual(80);
  });
});

// ---------------------------------------------------------------- handleQueueSms
function deps(over: Partial<QueueSmsDeps> = {}) {
  const calls: string[] = [];
  const d: QueueSmsDeps = {
    phoneIsKnown: vi.fn(async () => true),
    claim: vi.fn(async (): Promise<ClaimResult> => ({ kind: "claimed", rowId: "row-1" })),
    settle: vi.fn(async (a) => { calls.push(`settle:${a.status}`); }),
    send: vi.fn(async (): Promise<SendLike> => ({ ok: true, sid: "SM1" })),
    recordInbox: vi.fn(async () => { calls.push("inbox"); }),
    audit: vi.fn(async (a) => { calls.push(`audit:${a.action}`); }),
    now: () => 1_700_000_000_000,
    ...over,
  };
  return { d, calls };
}
const CTX = { accountId: "acct", userId: "user" };
const INPUT: QueueSmsInput = { phone: "+15550102030", body: "hi", customerName: "Sam", itemKey: GOOD.itemKey, idempotencyKey: GOOD.idempotencyKey };

describe("handleQueueSms", () => {
  it("sends, settles, records inbox and audits", async () => {
    const { d, calls } = deps();
    const r = await handleQueueSms(d, CTX, INPUT);
    expect(r).toEqual({ status: 200, body: { ok: true, deferred: false } });
    expect(d.send).toHaveBeenCalledWith("acct", "+15550102030", "hi", `cq:acct:${INPUT.idempotencyKey}`);
    expect(calls).toEqual(["settle:sent", "inbox", "audit:call_queue_sms_sent"]);
  });
  it("AC1: quiet-hours deferral is reported as deferred with sendAt", async () => {
    const { d, calls } = deps({ send: vi.fn(async () => ({ ok: true, sid: "deferred:9", deferred: true, sendAt: "2029-01-02T15:00:00Z" })) });
    const r = await handleQueueSms(d, CTX, INPUT);
    expect(r).toEqual({ status: 200, body: { ok: true, deferred: true, sendAt: "2029-01-02T15:00:00Z" } });
    expect(calls).toContain("settle:deferred");
    expect(calls).toContain("audit:call_queue_sms_deferred");
  });
  it("AC3: unknown number is refused before claiming or sending", async () => {
    const { d } = deps({ phoneIsKnown: vi.fn(async () => false) });
    const r = await handleQueueSms(d, CTX, INPUT);
    expect(r.status).toBe(403);
    expect(r.body.reason).toBe("UNKNOWN_CONTACT");
    expect(d.claim).not.toHaveBeenCalled();
    expect(d.send).not.toHaveBeenCalled();
  });
  it("AC3: contact-lookup failure fails closed", async () => {
    const { d } = deps({ phoneIsKnown: vi.fn(async () => { throw new Error("db down"); }) });
    const r = await handleQueueSms(d, CTX, INPUT);
    expect(r.status).toBe(500);
    expect(d.send).not.toHaveBeenCalled();
  });
  it("AC2: replay returns the stored result and never sends", async () => {
    const { d } = deps({ claim: vi.fn(async (): Promise<ClaimResult> => ({ kind: "replay", status: "deferred", sendAt: "2029-01-02T15:00:00Z" })) });
    const r = await handleQueueSms(d, CTX, INPUT);
    expect(r).toEqual({ status: 200, body: { ok: true, duplicate: true, deferred: true, sendAt: "2029-01-02T15:00:00Z" } });
    expect(d.send).not.toHaveBeenCalled();
  });
  it.each([
    ["in_flight", 409, "IN_FLIGHT"],
    ["recent", 409, "RECENTLY_TEXTED"],
  ] as const)("claim %s -> %i", async (kind, status, reason) => {
    const { d } = deps({ claim: vi.fn(async () => ({ kind }) as ClaimResult) });
    const r = await handleQueueSms(d, CTX, INPUT);
    expect(r.status).toBe(status);
    expect(r.body.reason).toBe(reason);
    expect(d.send).not.toHaveBeenCalled();
  });
  it("claim error -> 500 and no send", async () => {
    const { d } = deps({ claim: vi.fn(async () => { throw new Error("x"); }) });
    expect((await handleQueueSms(d, CTX, INPUT)).status).toBe(500);
    expect(d.send).not.toHaveBeenCalled();
  });
  it.each(["A2P_NOT_APPROVED", "OPTED_OUT", "NOT_CONFIGURED", "TWILIO_ERROR", "FRAUD_BLOCKED", "QUIET_HOURS", "QUEUE_ERROR"])("provider refusal %s -> 422 + friendly + failed row", async (reason) => {
    const { d, calls } = deps({ send: vi.fn(async () => ({ ok: false, reason, detail: "d" })) });
    const r = await handleQueueSms(d, CTX, INPUT);
    expect(r.status).toBe(422);
    expect(r.body.error).toBe(FRIENDLY[reason]);
    expect(calls).toContain("settle:failed");
    expect(calls).not.toContain("inbox");
  });
  it("send throws -> 502, row left in 'sending' (no settle)", async () => {
    const { d, calls } = deps({ send: vi.fn(async () => { throw new Error("net"); }) });
    const r = await handleQueueSms(d, CTX, INPUT);
    expect(r.status).toBe(502);
    expect(calls).toEqual([]);
  });
  it("settle failure after a successful send does not turn into an error", async () => {
    const { d } = deps({ settle: vi.fn(async () => { throw new Error("db"); }) });
    expect((await handleQueueSms(d, CTX, INPUT)).status).toBe(200);
  });
  it("audit receives no phone number and no body", async () => {
    const { d } = deps();
    await handleQueueSms(d, CTX, INPUT);
    const arg = (d.audit as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(JSON.stringify(arg)).not.toContain("5550102030");
    expect(JSON.stringify(arg)).not.toContain('"hi"');
  });
});

// ---------------------------------------------------------------- claimSend
const NOW = 1_700_000_100_000;
const claimArgs = (over: Partial<Parameters<typeof claimSend>[1]> = {}) => ({ accountId: "acct", userId: "u1", idempotencyKey: "k-0000000000000001", itemKey: "quote_followup:quotes:1", now: NOW, ...over });

describe("claimSend", () => {
  it("first request claims", async () => {
    const { db, tables } = makeDb();
    const r = await claimSend(db, claimArgs());
    expect(r.kind).toBe("claimed");
    expect(tables.call_queue_sms_sends).toHaveLength(1);
    expect(tables.call_queue_sms_sends[0]).toMatchObject({ status: "sending", user_id: "acct", performed_by: "u1" });
  });
  it("same key while sending -> in_flight", async () => {
    const { db } = makeDb();
    await claimSend(db, claimArgs());
    expect((await claimSend(db, claimArgs())).kind).toBe("in_flight");
  });
  it("same key after sent -> replay (no second row)", async () => {
    const { db, tables } = makeDb();
    await claimSend(db, claimArgs());
    await settleSend(db, { accountId: "acct", idempotencyKey: "k-0000000000000001", status: "sent", sid: "SM1" }, new Date(NOW).toISOString());
    expect(await claimSend(db, claimArgs())).toEqual({ kind: "replay", status: "sent", sendAt: null });
    expect(tables.call_queue_sms_sends).toHaveLength(1);
  });
  it("replay of a deferred send returns sendAt", async () => {
    const { db } = makeDb();
    await claimSend(db, claimArgs());
    await settleSend(db, { accountId: "acct", idempotencyKey: "k-0000000000000001", status: "deferred", sendAt: "2029-01-02T15:00:00Z", sid: "d" }, new Date(NOW).toISOString());
    expect(await claimSend(db, claimArgs())).toEqual({ kind: "replay", status: "deferred", sendAt: "2029-01-02T15:00:00Z" });
  });
  it("same key after failed -> re-opens the same row", async () => {
    const { db, tables } = makeDb();
    const first = await claimSend(db, claimArgs());
    await settleSend(db, { accountId: "acct", idempotencyKey: "k-0000000000000001", status: "failed", failureReason: "TWILIO_ERROR" }, new Date(NOW).toISOString());
    const again = await claimSend(db, claimArgs());
    expect(again).toEqual(first);
    expect(tables.call_queue_sms_sends).toHaveLength(1);
    expect(tables.call_queue_sms_sends[0]).toMatchObject({ status: "sending", failure_reason: null });
  });
  it("different key, same item, inside the window -> recent (and the loser row is closed)", async () => {
    const { db, tables } = makeDb();
    await claimSend(db, claimArgs());
    const r = await claimSend(db, claimArgs({ idempotencyKey: "k-0000000000000002" }));
    expect(r).toEqual({ kind: "recent" });
    const loser = tables.call_queue_sms_sends.find((x) => x.idempotency_key === "k-0000000000000002");
    expect(loser).toMatchObject({ status: "failed", failure_reason: "RECENTLY_TEXTED" });
  });
  it("a recent attempt that FAILED does not block a new key", async () => {
    const { db } = makeDb();
    await claimSend(db, claimArgs());
    await settleSend(db, { accountId: "acct", idempotencyKey: "k-0000000000000001", status: "failed", failureReason: "OPTED_OUT" }, new Date(NOW).toISOString());
    expect((await claimSend(db, claimArgs({ idempotencyKey: "k-0000000000000002" }))).kind).toBe("claimed");
  });
  it("rows older than the window do not block", async () => {
    const old = new Date(1_700_000_000_000 - RECENT_WINDOW_MS * 3).toISOString();
    const { db } = makeDb({ call_queue_sms_sends: [{ id: "old", user_id: "acct", item_key: "quote_followup:quotes:1", idempotency_key: "k-old-0000000000", status: "sent", created_at: old }] });
    expect((await claimSend(db, claimArgs())).kind).toBe("claimed");
  });
  it("another tenant's identical item key does not block", async () => {
    const { db } = makeDb();
    await claimSend(db, claimArgs({ accountId: "other" }));
    expect((await claimSend(db, claimArgs())).kind).toBe("claimed");
  });
  it("the same idempotency key in another tenant is independent", async () => {
    const { db } = makeDb();
    await claimSend(db, claimArgs({ accountId: "other" }));
    expect((await claimSend(db, claimArgs())).kind).toBe("claimed");
  });
  it("concurrent requests for the same item: exactly one claims", async () => {
    const { db } = makeDb();
    const results = await Promise.all([
      claimSend(db, claimArgs({ idempotencyKey: "k-0000000000000001" })),
      claimSend(db, claimArgs({ idempotencyKey: "k-0000000000000002" })),
      claimSend(db, claimArgs({ idempotencyKey: "k-0000000000000003" })),
    ]);
    expect(results.filter((r) => r.kind === "claimed")).toHaveLength(1);
  });
  it("db insert error surfaces (caller fails closed)", async () => {
    const { db } = makeDb({}, { failInsertOnce: "call_queue_sms_sends" });
    await expect(claimSend(db, claimArgs())).rejects.toThrow("boom");
  });
});

// ---------------------------------------------------------------- recordInboxMessage
describe("recordInboxMessage", () => {
  const A = { accountId: "acct", phone: "+15550102030", body: "hi", customerName: "Sam", sid: "SM1" };
  it("new conversation starts read (AC5) and gets the message", async () => {
    const { db, tables } = makeDb();
    await recordInboxMessage(db, A, "2029-01-01T00:00:00Z");
    expect(tables.sms_conversations).toHaveLength(1);
    expect(tables.sms_conversations[0]).toMatchObject({ unread: false, customer_name: "Sam", customer_phone: "+15550102030" });
    expect(tables.sms_messages[0]).toMatchObject({ direction: "outbound", body: "hi", provider_sid: "SM1" });
  });
  it("existing conversation keeps its unread flag", async () => {
    const { db, tables } = makeDb({ sms_conversations: [{ id: "c1", user_id: "acct", customer_phone: "+15550102030", unread: true }] });
    await recordInboxMessage(db, A, "2029-01-01T00:00:00Z");
    expect(tables.sms_conversations).toHaveLength(1);
    expect(tables.sms_conversations[0].unread).toBe(true);
    expect(tables.sms_conversations[0].last_message_at).toBe("2029-01-01T00:00:00Z");
    expect(tables.sms_messages).toHaveLength(1);
  });
  it("never throws on db failure", async () => {
    const { db } = makeDb({}, { failInsertOnce: "sms_conversations" });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(recordInboxMessage(db, A, "2029-01-01T00:00:00Z")).resolves.toBeUndefined();
    spy.mockRestore();
  });
});
