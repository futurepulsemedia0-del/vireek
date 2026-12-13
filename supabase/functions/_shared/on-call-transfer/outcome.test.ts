// @vitest-environment node
import { describe, expect, it } from "vitest";
import { mapEndedReason, recordTransferOutcome } from "./outcome.ts";
import type { DbLike } from "./runtime.ts";

type Res = { data?: unknown; error?: unknown };
interface Call { table?: string; ops: [string, unknown[]][] }
function fakeDb(handler: (c: Call) => Res) {
  const calls: Call[] = [];
  const db: DbLike = {
    from: (table) => {
      const c: Call = { table, ops: [] }; calls.push(c);
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "order", "limit", "maybeSingle", "update"]) b[m] = (...a: unknown[]) => { c.ops.push([m, a]); return b; };
      b.then = (ok: (r: Res) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(handler(c)).then(ok, bad);
      return b;
    },
    rpc: () => { throw new Error("unused"); },
  };
  return { db, calls };
}
const U = "11111111-1111-1111-1111-111111111111";
const isUpdate = (c: Call) => c.ops.some((o) => o[0] === "update");

describe("mapEndedReason", () => {
  it("forwarded is unconfirmed, never connected (Vapi: it does not prove the destination answered)", () => {
    expect(mapEndedReason("assistant-forwarded-call")).toEqual({ status: "unconfirmed", detail: "assistant-forwarded-call" });
  });
  it("documented transfer failures", () => {
    expect(mapEndedReason("call.forwarding.no-answer")?.status).toBe("no_answer");
    expect(mapEndedReason("call.forwarding.operator-busy")?.status).toBe("busy");
    expect(mapEndedReason("call.in-progress.error-transfer-failed")?.status).toBe("failed");
    expect(mapEndedReason("call.in-progress.error-warm-transfer-silence-timeout")?.status).toBe("failed");
    expect(mapEndedReason("call.in-progress.error-warm-transfer-assistant-cancelled")?.status).toBe("failed");
  });
  it("caller hanging up around a warm transfer is not a destination failure", () => {
    expect(mapEndedReason("customer-ended-call-before-warm-transfer")?.status).toBe("unconfirmed");
    expect(mapEndedReason("customer-ended-call-after-warm-transfer-attempt")?.status).toBe("unconfirmed");
  });
  it("anything else is unconfirmed with a sanitized, capped slug", () => {
    expect(mapEndedReason("customer-ended-call")?.status).toBe("unconfirmed");
    const d = mapEndedReason("Weird <b>reason</b>; DROP TABLE x " + "z".repeat(200))!.detail;
    expect(d).toMatch(/^[a-z0-9._-]{1,80}$/);
  });
  it("missing or empty input yields null", () => {
    expect(mapEndedReason(undefined)).toBeNull();
    expect(mapEndedReason("")).toBeNull();
    expect(mapEndedReason("   ")).toBeNull();
    expect(mapEndedReason(42)).toBeNull();
    expect(mapEndedReason("<>")).toBeNull();
  });
});

describe("recordTransferOutcome", () => {
  const planned = (c: Call): Res => (isUpdate(c) ? { error: null } : { data: { id: "a1", status: "planned" } });
  it("updates the latest attempt, scoped to the tenant and to non-terminal statuses", async () => {
    const { db, calls } = fakeDb(planned);
    expect(await recordTransferOutcome(db, U, "call-1", "call.forwarding.no-answer")).toBe(true);
    const sel = calls[0];
    expect(sel.ops).toContainEqual(["eq", ["user_id", U]]);
    expect(sel.ops).toContainEqual(["order", ["attempt_no", { ascending: false }]]);
    const up = calls[1];
    expect(up.ops).toContainEqual(["update", [{ status: "no_answer", detail: "call.forwarding.no-answer" }]]);
    expect(up.ops).toContainEqual(["eq", ["user_id", U]]);
    expect(up.ops).toContainEqual(["in", ["status", ["planned", "unconfirmed"]]]);
  });
  it("never rewrites a terminal status", async () => {
    const { db, calls } = fakeDb(() => ({ data: { id: "a1", status: "failed" } }));
    expect(await recordTransferOutcome(db, U, "c", "call.forwarding.no-answer")).toBe(false);
    expect(calls.length).toBe(1);
  });
  it("an unconfirmed row is not rewritten with another unconfirmed, but can still become a real outcome", async () => {
    const unc = (c: Call): Res => (isUpdate(c) ? { error: null } : { data: { id: "a1", status: "unconfirmed" } });
    expect(await recordTransferOutcome(fakeDb(unc).db, U, "c", "customer-ended-call")).toBe(false);
    expect(await recordTransferOutcome(fakeDb(unc).db, U, "c", "call.forwarding.operator-busy")).toBe(true);
  });
  it("no attempt row, unusable reason, db error or throw: false and no write", async () => {
    const none = fakeDb(() => ({ data: null }));
    expect(await recordTransferOutcome(none.db, U, "c", "assistant-forwarded-call")).toBe(false);
    expect(await recordTransferOutcome(fakeDb(planned).db, U, "c", undefined)).toBe(false);
    expect(await recordTransferOutcome(fakeDb(() => ({ error: { message: "x" } })).db, U, "c", "assistant-forwarded-call")).toBe(false);
    expect(await recordTransferOutcome(fakeDb(() => { throw new Error("boom"); }).db, U, "c", "assistant-forwarded-call")).toBe(false);
    expect(none.calls.some(isUpdate)).toBe(false);
  });
});
