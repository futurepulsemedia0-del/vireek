import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { autoTagCallDisposition, classifyCallOutcome, type CallFacts } from "./autoDisposition.ts";

const base: CallFacts = { status: "answered", booking_outcome: null, is_voicemail: false, duration_seconds: 120, transcript: "agent: hi\ncaller: hello" };

describe("classifyCallOutcome", () => {
  it("spam status wins over everything", () => {
    expect(classifyCallOutcome({ ...base, status: "spam", booking_outcome: "booked", is_voicemail: true })).toEqual({ outcome: "spam", confidence: 0.95 });
  });
  it("booked via booking_outcome or status", () => {
    expect(classifyCallOutcome({ ...base, booking_outcome: "booked" })?.outcome).toBe("booked");
    expect(classifyCallOutcome({ ...base, status: "booked" })?.outcome).toBe("booked");
  });
  it("voicemail is no_answer", () => {
    expect(classifyCallOutcome({ ...base, is_voicemail: true })).toEqual({ outcome: "no_answer", confidence: 0.75 });
  });
  it("a short call with no transcript is no_answer; whitespace counts as empty", () => {
    expect(classifyCallOutcome({ ...base, transcript: "  \n ", duration_seconds: 10 })?.outcome).toBe("no_answer");
    expect(classifyCallOutcome({ ...base, transcript: null, duration_seconds: null })?.outcome).toBe("no_answer");
  });
  it("a sealed transcript counts as a transcript (sealed values are non-empty), so no false no_answer", () => {
    expect(classifyCallOutcome({ ...base, transcript: "sealed://unavailable", duration_seconds: 5 })).toBeNull();
  });
  it("a long call with no transcript is left to staff", () => {
    expect(classifyCallOutcome({ ...base, transcript: null, duration_seconds: 11 })).toBeNull();
  });
  it("an ordinary answered call is not tagged", () => {
    expect(classifyCallOutcome(base)).toBeNull();
  });
});

function fakeAdmin(
  call: Record<string, unknown> | null,
  rpcResult: { data: unknown; error: unknown },
  flag: { data: unknown; error: unknown } = { data: true, error: null },
) {
  const rpc = vi.fn(async (fn: string) => (fn === "flag_evaluate" ? flag : rpcResult));
  const maybeSingle = vi.fn().mockResolvedValue({ data: call, error: null });
  const chain: Record<string, unknown> = {};
  chain.select = () => chain;
  chain.eq = () => chain;
  chain.maybeSingle = maybeSingle;
  const from = vi.fn(() => chain);
  return { admin: { from, rpc } as unknown as SupabaseClient, rpc, from };
}

const callRow = { ...base, caller_name: "  Dana  ", caller_phone: "+4915100000", customer_id: null };

describe("autoTagCallDisposition", () => {
  it("returns call_not_found when the call is not the tenant's", async () => {
    const { admin, rpc } = fakeAdmin(null, { data: null, error: null });
    expect(await autoTagCallDisposition(admin, { callId: "c", userId: "u" })).toEqual({ tagged: false, reason: "call_not_found" });
    expect(rpc).toHaveBeenCalledTimes(1); // only the flag check
  });

  it("does nothing for an unconfident call", async () => {
    const { admin, rpc } = fakeAdmin(callRow, { data: null, error: null });
    expect(await autoTagCallDisposition(admin, { callId: "c", userId: "u" })).toEqual({ tagged: false, reason: "not_confident" });
    expect(rpc).toHaveBeenCalledTimes(1); // only the flag check
  });

  it("spam: one atomic RPC call, no task payload", async () => {
    const { admin, rpc } = fakeAdmin({ ...callRow, status: "spam" }, { data: { tagged: true, task_created: false }, error: null });
    const r = await autoTagCallDisposition(admin, { callId: "c1", userId: "u1" });
    expect(r).toEqual({ tagged: true, outcome: "spam", taskCreated: false });
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith("auto_tag_call_disposition", { p_call_id: "c1", p_user_id: "u1", p_outcome: "spam", p_confidence: 0.95, p_task: null });
  });

  it("no_answer: sends a capped call-back task due in about two hours", async () => {
    const { admin, rpc } = fakeAdmin({ ...callRow, is_voicemail: true, caller_name: "x".repeat(400) }, { data: { tagged: true, task_created: true }, error: null });
    const before = Date.now();
    const r = await autoTagCallDisposition(admin, { callId: "c2", userId: "u2" });
    expect(r).toEqual({ tagged: true, outcome: "no_answer", taskCreated: true });
    const args = rpc.mock.calls[1][1] as { p_task: { title: string; description: string; due_at: string } };
    expect(args.p_task.title.length).toBeLessThanOrEqual(200);
    expect(args.p_task.title.startsWith("Call back ")).toBe(true);
    const due = Date.parse(args.p_task.due_at);
    expect(due - before).toBeGreaterThanOrEqual(2 * 3_600_000 - 1000);
    expect(due - before).toBeLessThan(2 * 3_600_000 + 5000);
  });

  it("falls back to the phone number, then to 'caller', for the task title", async () => {
    const a = fakeAdmin({ ...callRow, is_voicemail: true, caller_name: " ", caller_phone: "+49123" }, { data: { tagged: true, task_created: true }, error: null });
    await autoTagCallDisposition(a.admin, { callId: "c", userId: "u" });
    expect((a.rpc.mock.calls[1][1] as { p_task: { title: string } }).p_task.title).toBe("Call back +49123");
    const b = fakeAdmin({ ...callRow, is_voicemail: true, caller_name: null, caller_phone: null }, { data: { tagged: true, task_created: true }, error: null });
    await autoTagCallDisposition(b.admin, { callId: "c", userId: "u" });
    expect((b.rpc.mock.calls[1][1] as { p_task: { title: string } }).p_task.title).toBe("Call back caller");
  });

  it("surfaces already_tagged (a human decision wins)", async () => {
    const { admin } = fakeAdmin({ ...callRow, status: "spam" }, { data: { tagged: false, reason: "already_tagged" }, error: null });
    expect(await autoTagCallDisposition(admin, { callId: "c", userId: "u" })).toEqual({ tagged: false, reason: "already_tagged" });
  });

  it("an RPC error is reported, never thrown", async () => {
    const { admin } = fakeAdmin({ ...callRow, status: "spam" }, { data: null, error: { message: "boom" } });
    expect(await autoTagCallDisposition(admin, { callId: "c", userId: "u" })).toEqual({ tagged: false, reason: "rpc_failed" });
  });

  it("an unexpected throw is reported, never thrown", async () => {
    const admin = { from: () => { throw new Error("db down"); } } as unknown as SupabaseClient;
    expect(await autoTagCallDisposition(admin, { callId: "c", userId: "u" })).toEqual({ tagged: false, reason: "error" });
  });

  it("kill switch OFF: nothing is read or written", async () => {
    const { admin, rpc, from } = fakeAdmin({ ...callRow, status: "spam" }, { data: { tagged: true }, error: null }, { data: false, error: null });
    expect(await autoTagCallDisposition(admin, { callId: "c", userId: "u" })).toEqual({ tagged: false, reason: "disabled" });
    expect(from).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("flag_evaluate", { p_key: "call_disposition_auto_tag", p_tenant: "u" });
  });

  it("a flag that cannot be evaluated keeps tagging on (fail-open, behaviour unchanged)", async () => {
    const err = fakeAdmin({ ...callRow, status: "spam" }, { data: { tagged: true, task_created: false }, error: null }, { data: null, error: { message: "down" } });
    expect((await autoTagCallDisposition(err.admin, { callId: "c", userId: "u" })).tagged).toBe(true);
    const odd = fakeAdmin({ ...callRow, status: "spam" }, { data: { tagged: true, task_created: false }, error: null }, { data: "yes", error: null });
    expect((await autoTagCallDisposition(odd.admin, { callId: "c", userId: "u" })).tagged).toBe(true);
  });
});
