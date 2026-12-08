// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createApprovalHandler, type AuthResult } from "./handler.ts";
import type { RpcClient } from "./requireApproval.ts";

const A = "00000000-0000-0000-0000-00000000aa01";
const B = "00000000-0000-0000-0000-00000000aa02";
const RID = "22222222-2222-4222-8222-222222222222";

/** A tiny in-memory model of the database rules, so the handler is tested against the SAME semantics as the SQL. */
function fakeDb() {
  const requests = new Map<string, { by: string; status: string; action: string }>();
  const denials: unknown[] = [];
  const admin: RpcClient = {
    rpc: async (fn, a) => {
      if (fn === "approval_request_create") {
        requests.set(RID, { by: a.p_actor as string, status: "pending", action: a.p_action as string });
        return { data: RID, error: null };
      }
      if (fn === "approval_request_decide") {
        const r = requests.get(a.p_id as string);
        if (!r) return { data: null, error: { code: "P0002", message: "approval: not_found" } };
        if (r.by === a.p_actor) return { data: null, error: { code: "42501", message: "approval: self_approval_forbidden" } };
        if (r.status !== "pending") return { data: null, error: { code: "P0001", message: "approval: not_pending" } };
        r.status = a.p_approve ? "approved" : "rejected";
        return { data: r.status, error: null };
      }
      if (fn === "approval_request_cancel") {
        const r = requests.get(a.p_id as string);
        if (!r) return { data: null, error: { code: "P0002", message: "x" } };
        if (r.by !== a.p_actor) return { data: null, error: { code: "42501", message: "approval: only the requester can cancel" } };
        r.status = "cancelled";
        return { data: "cancelled", error: null };
      }
      if (fn === "approval_record_denial") { denials.push(a); return { data: null, error: null }; }
      return { data: null, error: { message: "unexpected" } };
    },
  };
  return { admin, requests, denials };
}

const as = (userId: string): ((req: Request) => Promise<AuthResult>) => async () => ({ ok: true, userId });
const post = (body: unknown) => new Request("https://x.test/approval-requests", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
const create = { action: "create", approvalAction: "account_erasure", targetType: "account", targetId: "acc-9", params: { scope: "full" }, reason: "Customer asked for erasure by ticket ZD-5" };

describe("approval-requests handler", () => {
  it("answers 401/403 from the injected authentication and never calls the database", async () => {
    const db = fakeDb();
    const h = createApprovalHandler({ authenticate: async () => ({ ok: false, status: 403, message: "Staff access required." }), admin: db.admin });
    const res = await h(post(create));
    expect(res.status).toBe(403);
    expect(db.requests.size).toBe(0);
  });

  it("rejects non-POST, bad JSON, oversized bodies, unknown actions", async () => {
    const h = createApprovalHandler({ authenticate: as(A), admin: fakeDb().admin });
    expect((await h(new Request("https://x.test", { method: "GET" }))).status).toBe(405);
    expect((await h(post("{nope"))).status).toBe(400);
    expect((await h(post("[1]"))).status).toBe(400);
    expect((await h(post("x".repeat(9000)))).status).toBe(413);
    expect((await h(post({ action: "approve_everything" }))).status).toBe(400);
    expect((await h(new Request("https://x.test", { method: "OPTIONS" }))).status).toBe(204);
  });

  it("validates create input (unknown action, secrets in params, bad target)", async () => {
    const h = createApprovalHandler({ authenticate: as(A), admin: fakeDb().admin });
    expect((await h(post({ ...create, approvalAction: "wire_money" }))).status).toBe(422);
    expect((await h(post({ ...create, params: { api_key: "sk_live_x" } }))).status).toBe(422);
    expect((await h(post({ ...create, targetType: "Bad Type" }))).status).toBe(422);
    expect((await h(post({ ...create, targetId: "" }))).status).toBe(422);
    expect((await h(post({ ...create, reason: 5 }))).status).toBe(422);
  });

  it("SELF-APPROVAL IS BLOCKED: the requester gets 403 self_approval_forbidden and the refusal is recorded", async () => {
    const db = fakeDb();
    const asA = createApprovalHandler({ authenticate: as(A), admin: db.admin });
    const created = await (await asA(post(create))).json();
    expect(created).toEqual({ ok: true, id: RID });

    for (const approve of [true, false]) {
      const res = await asA(post({ action: "decide", id: RID, approve }));
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ ok: false, code: "self_approval_forbidden" });
    }
    expect(db.requests.get(RID)?.status).toBe("pending");
    expect(db.denials).toHaveLength(2);
    expect(db.denials[0]).toEqual({ p_actor: A, p_request: RID, p_action: null, p_code: "self_approval_forbidden" });
  });

  it("a different staff member can approve; a decided request cannot be decided again", async () => {
    const db = fakeDb();
    await createApprovalHandler({ authenticate: as(A), admin: db.admin })(post(create));
    const asB = createApprovalHandler({ authenticate: as(B), admin: db.admin });
    const ok = await asB(post({ action: "decide", id: RID, approve: true, note: "checked the ticket" }));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, status: "approved" });
    const again = await asB(post({ action: "decide", id: RID, approve: false }));
    expect(again.status).toBe(409);
  });

  it("maps expiry to 410 and unknown ids to 404", async () => {
    const admin: RpcClient = { rpc: async () => ({ data: "expired", error: null }) };
    const h = createApprovalHandler({ authenticate: as(B), admin });
    expect((await h(post({ action: "decide", id: RID, approve: true }))).status).toBe(410);
    const h2 = createApprovalHandler({ authenticate: as(B), admin: fakeDb().admin });
    expect((await h2(post({ action: "decide", id: RID, approve: true }))).status).toBe(404);
  });

  it("only the requester can cancel", async () => {
    const db = fakeDb();
    await createApprovalHandler({ authenticate: as(A), admin: db.admin })(post(create));
    expect((await createApprovalHandler({ authenticate: as(B), admin: db.admin })(post({ action: "cancel", id: RID }))).status).toBe(403);
    expect((await createApprovalHandler({ authenticate: as(A), admin: db.admin })(post({ action: "cancel", id: RID }))).status).toBe(200);
  });

  it("never echoes unexpected database errors", async () => {
    const admin: RpcClient = { rpc: async () => ({ data: null, error: { code: "XX000", message: "relation approval_requests exploded at 10.0.0.5" } }) };
    const res = await createApprovalHandler({ authenticate: as(A), admin })(post(create));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("10.0.0.5");
  });

  it("requires uuid ids and boolean decisions", async () => {
    const h = createApprovalHandler({ authenticate: as(B), admin: fakeDb().admin });
    expect((await h(post({ action: "decide", id: "nope", approve: true }))).status).toBe(422);
    expect((await h(post({ action: "decide", id: RID, approve: "yes" }))).status).toBe(422);
    expect((await h(post({ action: "cancel", id: "nope" }))).status).toBe(422);
  });
});
