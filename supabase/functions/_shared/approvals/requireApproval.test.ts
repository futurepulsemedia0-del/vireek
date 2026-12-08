// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { assertSafeParams, requireApproval, approvalDeniedBody, type RpcClient } from "./requireApproval.ts";

const ACTOR = "00000000-0000-0000-0000-00000000aa01";
const APPROVAL = "11111111-1111-4111-8111-111111111111";
const base = { action: "impersonation_grant" as const, actorId: ACTOR, targetType: "account", targetId: "acc-1", params: { minutes: 30 } };

function client(map: Record<string, (args: Record<string, unknown>) => { data: unknown; error: { message: string; code?: string } | null } | Promise<never>>) {
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const admin: RpcClient = {
    rpc: (fn, args) => {
      calls.push({ fn, args });
      const h = map[fn];
      if (!h) return Promise.resolve({ data: null, error: { message: `unexpected ${fn}` } });
      return Promise.resolve(h(args) as never);
    },
  };
  return { admin, calls };
}

describe("requireApproval", () => {
  it("is a no-op while the action is not enforced (default behaviour is unchanged)", async () => {
    const { admin, calls } = client({ approval_enforced: () => ({ data: false, error: null }) });
    const r = await requireApproval({ admin }, base);
    expect(r).toEqual({ ok: true, enforced: false, approvalId: null });
    expect(calls.map((c) => c.fn)).toEqual(["approval_enforced"]);
  });

  it("spends the approval for exactly this actor, target and params", async () => {
    const { admin, calls } = client({
      approval_enforced: () => ({ data: true, error: null }),
      approval_consume: () => ({ data: { ok: true, id: APPROVAL }, error: null }),
    });
    const r = await requireApproval({ admin }, base);
    expect(r).toEqual({ ok: true, enforced: true, approvalId: APPROVAL });
    expect(calls[1].args).toEqual({ p_actor: ACTOR, p_action: "impersonation_grant", p_target_type: "account", p_target_id: "acc-1", p_params: { minutes: 30 } });
  });

  it.each([
    ["approval_required", 403],
    ["approval_pending", 403],
    ["approval_rejected", 403],
    ["approval_expired", 403],
    ["approval_used", 409],
  ])("refuses with %s (%i) and records the refusal", async (code, status) => {
    const { admin, calls } = client({
      approval_enforced: () => ({ data: true, error: null }),
      approval_consume: () => ({ data: { ok: false, code }, error: null }),
      approval_record_denial: () => ({ data: null, error: null }),
    });
    const r = await requireApproval({ admin }, base);
    expect(r).toMatchObject({ ok: false, code, status, action: "impersonation_grant" });
    expect(calls.at(-1)).toEqual({ fn: "approval_record_denial", args: { p_actor: ACTOR, p_request: null, p_action: "impersonation_grant", p_code: code } });
  });

  it("an unknown denial code from the database still refuses (as approval_required)", async () => {
    const { admin } = client({
      approval_enforced: () => ({ data: true, error: null }),
      approval_consume: () => ({ data: { ok: false, code: "something_else" }, error: null }),
      approval_record_denial: () => ({ data: null, error: null }),
    });
    expect(await requireApproval({ admin }, base)).toMatchObject({ ok: false, code: "approval_required", status: 403 });
  });

  it("fails CLOSED when the switch cannot be read", async () => {
    const { admin } = client({ approval_enforced: () => ({ data: null, error: { message: "db down" } }) });
    expect(await requireApproval({ admin }, base)).toMatchObject({ ok: false, code: "approval_unavailable", status: 503 });
  });

  it("fails CLOSED on a malformed answer from the switch or from consume", async () => {
    const a = client({ approval_enforced: () => ({ data: "yes", error: null }) });
    expect(await requireApproval({ admin: a.admin }, base)).toMatchObject({ ok: false, code: "approval_unavailable" });
    const b = client({
      approval_enforced: () => ({ data: true, error: null }),
      approval_consume: () => ({ data: { ok: true, id: "not-a-uuid" }, error: null }),
      approval_record_denial: () => ({ data: null, error: null }),
    });
    expect(await requireApproval({ admin: b.admin }, base)).toMatchObject({ ok: false });
  });

  it("fails CLOSED when an RPC throws", async () => {
    const admin: RpcClient = { rpc: () => { throw new Error("boom"); } };
    const log = vi.fn();
    expect(await requireApproval({ admin, log }, base)).toMatchObject({ ok: false, code: "approval_unavailable", status: 503 });
    expect(log).toHaveBeenCalled();
  });

  it("a failing denial log never turns a refusal into a pass", async () => {
    const { admin } = client({
      approval_enforced: () => ({ data: true, error: null }),
      approval_consume: () => ({ data: { ok: false, code: "approval_required" }, error: null }),
      approval_record_denial: () => { throw new Error("log down"); },
    });
    expect(await requireApproval({ admin }, base)).toMatchObject({ ok: false, code: "approval_required" });
  });

  it("rejects bad input before touching the database", async () => {
    const { admin, calls } = client({});
    for (const bad of [
      { ...base, actorId: "nope" },
      { ...base, targetType: "Bad Type" },
      { ...base, targetId: "" },
      { ...base, targetId: "x".repeat(121) },
      { ...base, params: { api_key: "sk_live_123" } },
      { ...base, action: "wire_money" as never },
    ]) {
      expect(await requireApproval({ admin }, bad)).toMatchObject({ ok: false, code: "approval_invalid", status: 400 });
    }
    expect(calls).toHaveLength(0);
  });

  it("builds a stable HTTP body", async () => {
    const { admin } = client({
      approval_enforced: () => ({ data: true, error: null }),
      approval_consume: () => ({ data: { ok: false, code: "approval_pending" }, error: null }),
      approval_record_denial: () => ({ data: null, error: null }),
    });
    const r = await requireApproval({ admin }, base);
    if (r.ok) throw new Error("expected a denial");
    expect(approvalDeniedBody(r)).toEqual({ error: r.message, code: "approval_pending", action: "impersonation_grant", message: r.message });
  });
});

describe("assertSafeParams", () => {
  it("accepts plain identifiers and options", () => {
    expect(() => assertSafeParams({ module: "ai", state: "on", expires_on: null, n: 3, list: ["a"] })).not.toThrow();
  });
  it.each(["secret", "token", "password", "api_key", "apiKey", "private-key", "Authorization", "access_token", "credentials", "otp"])("refuses a %s key, also nested", (key) => {
    expect(() => assertSafeParams({ [key]: "x" })).toThrow(/secrets/);
    expect(() => assertSafeParams({ a: { b: { [key]: "x" } } })).toThrow(/secrets/);
  });
  it("refuses non-objects, huge and too-deep input", () => {
    expect(() => assertSafeParams(null)).toThrow();
    expect(() => assertSafeParams([])).toThrow();
    expect(() => assertSafeParams({ big: "x".repeat(5000) })).toThrow(/large/);
    expect(() => assertSafeParams({ a: { b: { c: { d: { e: { f: 1 } } } } } })).toThrow(/deeply/);
  });
});
