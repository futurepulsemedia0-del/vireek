// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildTransferCandidates } from "./plan.ts";
import { callerMessageFor, loadProfileEscalationPhone, planTransfer, type DbLike } from "./runtime.ts";

type Res = { data?: unknown; error?: unknown };
interface Call { table?: string; ops: [string, unknown[]][] }
function fakeDb(handler: (c: Call) => Res) {
  const calls: Call[] = [];
  const db: DbLike = {
    from: (table) => {
      const c: Call = { table, ops: [] }; calls.push(c);
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order", "limit", "maybeSingle", "upsert"]) b[m] = (...a: unknown[]) => { c.ops.push([m, a]); return b; };
      b.then = (ok: (r: Res) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(handler(c)).then(ok, bad);
      return b;
    },
    rpc: () => Promise.resolve({ data: null, error: null }) as never,
  };
  return { db, calls };
}
const U = "11111111-1111-1111-1111-111111111111";
const PE = "+15552220001", FWD = "+15552220009", HR = "+15552220004";
const NOW = new Date("2029-01-14T12:00:00Z");

describe("profile_escalation candidate order", () => {
  const base = { now: NOW, timeZone: "UTC" };
  it("emergency: after emergency and human_request rules, before forwarding", () => {
    const c = buildTransferCandidates({ ...base, isEmergency: true, humanRequested: true, emergencyRule: "+15552220003", humanRequestRule: HR, profileEscalation: PE, forwardingNumber: FWD });
    expect(c.map((x) => x.source)).toEqual(["emergency_rule", "human_request_rule", "profile_escalation", "forwarding_number"]);
  });
  it("human asked (non-emergency): human_request rule, profile number, forwarding", () => {
    const c = buildTransferCandidates({ ...base, isEmergency: false, humanRequested: true, humanRequestRule: HR, profileEscalation: PE, forwardingNumber: FWD });
    expect(c.map((x) => x.source)).toEqual(["human_request_rule", "profile_escalation", "forwarding_number"]);
  });
  it("neither emergency nor human request: profile number is not used", () => {
    const c = buildTransferCandidates({ ...base, isEmergency: false, humanRequested: false, profileEscalation: PE, forwardingNumber: FWD });
    expect(c.map((x) => x.source)).toEqual(["forwarding_number"]);
  });
  it("invalid or duplicate profile number is dropped", () => {
    expect(buildTransferCandidates({ ...base, isEmergency: true, humanRequested: false, profileEscalation: "12345" }).length).toBe(0);
    const c = buildTransferCandidates({ ...base, isEmergency: true, humanRequested: false, profileEscalation: FWD, forwardingNumber: FWD });
    expect(c).toEqual([{ source: "profile_escalation", phone: FWD, memberId: null }]);
  });
});

describe("loadProfileEscalationPhone", () => {
  const row = (d: Record<string, unknown>) => fakeDb(() => ({ data: d })).db;
  it("only when enabled, warm_transfer mode and valid E.164", async () => {
    expect(await loadProfileEscalationPhone(row({ escalation_enabled: true, escalation_mode: "warm_transfer", escalation_phone: PE }), U)).toBe(PE);
    expect(await loadProfileEscalationPhone(row({ escalation_enabled: false, escalation_mode: "warm_transfer", escalation_phone: PE }), U)).toBeNull();
    expect(await loadProfileEscalationPhone(row({ escalation_enabled: true, escalation_mode: "barge_in", escalation_phone: PE }), U)).toBeNull();
    expect(await loadProfileEscalationPhone(row({ escalation_enabled: true, escalation_mode: "warm_transfer", escalation_phone: "555" }), U)).toBeNull();
  });
  it("scopes to the tenant and swallows errors", async () => {
    const { db, calls } = fakeDb(() => ({ data: { escalation_enabled: true, escalation_mode: "warm_transfer", escalation_phone: PE } }));
    await loadProfileEscalationPhone(db, U);
    expect(calls[0].ops).toContainEqual(["eq", ["id", U]]);
    expect(await loadProfileEscalationPhone(fakeDb(() => ({ error: { message: "x" } })).db, U)).toBeNull();
    expect(await loadProfileEscalationPhone(fakeDb(() => { throw new Error("boom"); }).db, U)).toBeNull();
  });
});

describe("planTransfer with the Settings > Escalation number and operator attempts", () => {
  const happy = (c: Call): Res => {
    if (c.table === "profiles") return { data: { plan: "professional", stripe_subscription_id: "s", plan_tier_override: null, escalation_enabled: true, escalation_mode: "warm_transfer", escalation_phone: PE } };
    if (c.table === "warm_transfer_attempts") return { error: null };
    return { data: null };
  };
  const input = (over = {}) => ({ userId: U, vapiCallId: "call-1", callId: null, isEmergency: true, humanRequested: false, legacySchedule: null, emergencyRule: null, humanRequestRule: null, forwardingNumber: FWD, callerName: "Maria", summary: "No heat", rollout: "on" as const, now: NOW, ...over });
  it("emergency without rotation or rules falls to the Settings number (not forwarding)", async () => {
    const p = await planTransfer(fakeDb(happy).db, input());
    expect(p?.candidate.source).toBe("profile_escalation");
    expect(p?.destination.number).toBe(PE);
    expect(p?.destination.message).toBe(callerMessageFor("profile_escalation"));
  });
  it("operator attempt is stored as attempt 2 with initiated_by=operator", async () => {
    const { db, calls } = fakeDb(happy);
    await planTransfer(db, input({ attemptNo: 2, initiatedBy: "operator" }));
    const row = calls.find((c) => c.table === "warm_transfer_attempts")!.ops.find((o) => o[0] === "upsert")![1][0] as Record<string, unknown>;
    expect(row.attempt_no).toBe(2);
    expect(row.initiated_by).toBe("operator");
    expect(row.source).toBe("profile_escalation");
  });
  it("default attempt is 1 / ai", async () => {
    const { db, calls } = fakeDb(happy);
    await planTransfer(db, input());
    const row = calls.find((c) => c.table === "warm_transfer_attempts")!.ops.find((o) => o[0] === "upsert")![1][0] as Record<string, unknown>;
    expect(row.attempt_no).toBe(1);
    expect(row.initiated_by).toBe("ai");
  });
  it("non-emergency without a human request never loads the Settings number", async () => {
    const { db, calls } = fakeDb(happy);
    const p = await planTransfer(db, input({ isEmergency: false }));
    expect(p?.candidate.source).toBe("forwarding_number");
    expect(calls.filter((c) => c.table === "profiles").every((c) => !c.ops.some((o) => o[0] === "select" && String(o[1][0]).includes("escalation_enabled")))).toBe(true);
  });
});

describe("allowWarm=false (dashboard operator path)", () => {
  const happy = (c: Call): Res => {
    if (c.table === "profiles") return { data: { plan: "professional", stripe_subscription_id: "s", plan_tier_override: null } };
    return { error: null };
  };
  const input = (rollout: "on" | "shadow") => ({ userId: U, vapiCallId: "call-9", callId: null, isEmergency: false, humanRequested: true, legacySchedule: null, emergencyRule: null, humanRequestRule: HR, forwardingNumber: FWD, callerName: "Maria", summary: "No heat", rollout, now: NOW, attemptNo: 2, initiatedBy: "operator" as const, allowWarm: false });
  it("on: cold destination without transferPlan, ledger says cold", async () => {
    const { db, calls } = fakeDb(happy);
    const p = await planTransfer(db, input("on"));
    expect(p?.mode).toBe("cold");
    expect(p?.destination.transferPlan).toBeUndefined();
    const row = calls.find((c) => c.table === "warm_transfer_attempts")!.ops.find((o) => o[0] === "upsert")![1][0] as Record<string, unknown>;
    expect(row.transfer_mode).toBe("cold");
    expect(row.briefing_chars).toBe(0);
  });
  it("shadow: ledger still says cold", async () => {
    const { db, calls } = fakeDb(happy);
    await planTransfer(db, input("shadow"));
    const row = calls.find((c) => c.table === "warm_transfer_attempts")!.ops.find((o) => o[0] === "upsert")![1][0] as Record<string, unknown>;
    expect(row.transfer_mode).toBe("cold");
  });
});
