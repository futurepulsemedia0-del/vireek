// @vitest-environment node
import { describe, expect, it } from "vitest";
import { callerMessageFor, loadRotationTarget, loadWarmEntitled, parseRolloutMode, planTransfer, recordAttempt, type DbLike } from "./runtime.ts";

type Res = { data?: unknown; error?: unknown };
interface Call { table?: string; fn?: string; ops: [string, unknown[]][] }

function fakeDb(handler: (c: Call) => Res | Promise<Res>) {
  const calls: Call[] = [];
  const builder = (c: Call) => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "limit", "maybeSingle", "upsert", "insert"]) {
      b[m] = (...a: unknown[]) => { c.ops.push([m, a]); return b; };
    }
    b.then = (ok: (r: Res) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(handler(c)).then(ok, bad);
    return b;
  };
  const db: DbLike = {
    from: (table) => { const c: Call = { table, ops: [] }; calls.push(c); return builder(c); },
    rpc: (fn, args) => { const c: Call = { fn, ops: [["rpc", [args]]] }; calls.push(c); return builder(c); },
  };
  return { db, calls };
}

const U = "11111111-1111-1111-1111-111111111111";
const M = "22222222-2222-2222-2222-222222222222";
const ROT = "+15551110001", FWD = "+15551110009";

const happy = (c: Call): Res => {
  if (c.table === "profiles") return { data: { plan: "professional", stripe_subscription_id: "sub_1", plan_tier_override: null } };
  if (c.table === "business_profile") return { data: { timezone: "America/New_York" } };
  if (c.table === "on_call_schedules") return { data: { id: "sched-1" } };
  if (c.fn === "get_current_on_call") return { data: M };
  if (c.table === "team_members") return { data: { id: M, member_phone: ROT } };
  if (c.table === "warm_transfer_attempts") return { error: null };
  return { data: null };
};

const input = (over: Partial<Parameters<typeof planTransfer>[1]> = {}) => ({
  userId: U, vapiCallId: "call-abc", callId: null, isEmergency: true, humanRequested: false, legacySchedule: null,
  emergencyRule: null, humanRequestRule: null, forwardingNumber: FWD, callerName: "Maria Lopez", summary: "No heat",
  rollout: "on" as const, now: new Date("2029-01-14T02:30:00Z"), ...over,
});

describe("parseRolloutMode", () => {
  it("defaults to off", () => {
    expect(parseRolloutMode(undefined)).toBe("off");
    expect(parseRolloutMode("")).toBe("off");
    expect(parseRolloutMode("true")).toBe("off");
    expect(parseRolloutMode(" ON ")).toBe("on");
    expect(parseRolloutMode("Shadow")).toBe("shadow");
  });
});

describe("loadWarmEntitled", () => {
  it("true for professional with a subscription, false for free/starter-without-subscription, false on error", async () => {
    expect(await loadWarmEntitled(fakeDb(happy).db, U)).toBe(true);
    const free = fakeDb(() => ({ data: { plan: "starter", stripe_subscription_id: null, plan_tier_override: null } }));
    expect(await loadWarmEntitled(free.db, U)).toBe(false);
    expect(await loadWarmEntitled(fakeDb(() => ({ error: { message: "x" } })).db, U)).toBe(false);
    expect(await loadWarmEntitled(fakeDb(() => { throw new Error("boom"); }).db, U)).toBe(false);
  });
});

describe("loadRotationTarget", () => {
  it("returns the member and scopes every query to the tenant", async () => {
    const { db, calls } = fakeDb(happy);
    expect(await loadRotationTarget(db, U)).toEqual({ memberId: M, phone: ROT });
    const sched = calls.find((c) => c.table === "on_call_schedules")!;
    expect(sched.ops).toContainEqual(["eq", ["user_id", U]]);
    expect(sched.ops).toContainEqual(["eq", ["is_active", true]]);
    const tm = calls.find((c) => c.table === "team_members")!;
    expect(tm.ops).toContainEqual(["eq", ["account_owner_id", U]]);
  });
  it("null for: no schedule, rpc error, member from another tenant (no row), invalid phone, throw", async () => {
    expect(await loadRotationTarget(fakeDb((c) => c.table === "on_call_schedules" ? { data: null } : happy(c)).db, U)).toBeNull();
    expect(await loadRotationTarget(fakeDb((c) => c.fn ? { error: { message: "x" } } : happy(c)).db, U)).toBeNull();
    expect(await loadRotationTarget(fakeDb((c) => c.table === "team_members" ? { data: null } : happy(c)).db, U)).toBeNull();
    expect(await loadRotationTarget(fakeDb((c) => c.table === "team_members" ? { data: { id: M, member_phone: "555" } } : happy(c)).db, U)).toBeNull();
    expect(await loadRotationTarget(fakeDb(() => { throw new Error("boom"); }).db, U)).toBeNull();
  });
});

describe("recordAttempt", () => {
  it("upserts idempotently and stores only the last 4 digits", async () => {
    const { db, calls } = fakeDb(happy);
    const ok = await recordAttempt(db, { userId: U, vapiCallId: "c1", callId: null, candidate: { source: "on_call_rotation", phone: ROT, memberId: M }, mode: "cold", briefingChars: 0, shadow: false });
    expect(ok).toBe(true);
    const up = calls[0].ops.find((o) => o[0] === "upsert")!;
    const row = up[1][0] as Record<string, unknown>;
    expect(row.destination_last4).toBe("0001");
    expect(JSON.stringify(row)).not.toContain(ROT);
    expect(up[1][1]).toEqual({ onConflict: "user_id,vapi_call_id,attempt_no", ignoreDuplicates: true });
  });
  it("returns false (never throws) on db error", async () => {
    const r = await recordAttempt(fakeDb(() => ({ error: { message: "x" } })).db, { userId: U, vapiCallId: "c1", callId: null, candidate: { source: "forwarding_number", phone: FWD, memberId: null }, mode: "cold", briefingChars: 0, shadow: false });
    expect(r).toBe(false);
  });
});

describe("planTransfer", () => {
  it("off: returns null and touches nothing", async () => {
    const { db, calls } = fakeDb(happy);
    expect(await planTransfer(db, input({ rollout: "off" }))).toBeNull();
    expect(calls.length).toBe(0);
  });
  it("on + emergency + professional: rotation member, warm with briefing, attempt recorded", async () => {
    const { db, calls } = fakeDb(happy);
    const p = await planTransfer(db, input());
    expect(p?.candidate).toEqual({ source: "on_call_rotation", phone: ROT, memberId: M });
    expect(p?.mode).toBe("warm_message");
    expect(p?.destination.number).toBe(ROT);
    expect(p?.destination.transferPlan?.mode).toBe("warm-transfer-say-message");
    expect(p?.destination.transferPlan?.message).toContain("Maria Lopez");
    expect(p?.destination.message).toBe(callerMessageFor("on_call_rotation"));
    expect(calls.some((c) => c.table === "warm_transfer_attempts")).toBe(true);
  });
  it("on but plan below professional: still routes to on-call, but cold (no transferPlan)", async () => {
    const { db } = fakeDb((c) => c.table === "profiles" ? { data: { plan: "starter", stripe_subscription_id: "s", plan_tier_override: null } } : happy(c));
    const p = await planTransfer(db, input());
    expect(p?.candidate.phone).toBe(ROT);
    expect(p?.mode).toBe("cold");
    expect(p?.destination.transferPlan).toBeUndefined();
  });
  it("shadow: recorded with shadow=true, would-be mode kept, caller must keep legacy answer", async () => {
    const { db, calls } = fakeDb(happy);
    const p = await planTransfer(db, input({ rollout: "shadow" }));
    expect(p?.shadow).toBe(true);
    expect(p?.mode).toBe("cold");
    const row = calls.find((c) => c.table === "warm_transfer_attempts")!.ops.find((o) => o[0] === "upsert")![1][0] as Record<string, unknown>;
    expect(row.shadow).toBe(true);
    expect(row.transfer_mode).toBe("warm_message");
  });
  it("non-emergency never loads or uses the rotation", async () => {
    const { db, calls } = fakeDb(happy);
    const p = await planTransfer(db, input({ isEmergency: false }));
    expect(p?.candidate.source).toBe("forwarding_number");
    expect(calls.some((c) => c.table === "on_call_schedules")).toBe(false);
  });
  it("rotation lookup failure falls back to the next valid candidate", async () => {
    const { db } = fakeDb((c) => c.table === "on_call_schedules" ? { error: { message: "x" } } : happy(c));
    const p = await planTransfer(db, input({ emergencyRule: "+15551110005" }));
    expect(p?.candidate.source).toBe("emergency_rule");
  });
  it("returns null when no valid number exists (caller keeps its own error path)", async () => {
    const { db } = fakeDb(happy);
    expect(await planTransfer(db, input({ isEmergency: false, forwardingNumber: null }))).toBeNull();
  });
  it("attempt-ledger failure does not break the transfer", async () => {
    const { db } = fakeDb((c) => c.table === "warm_transfer_attempts" ? { error: { message: "x" } } : happy(c));
    expect((await planTransfer(db, input()))?.destination.number).toBe(ROT);
  });
});
