import { describe, expect, it, vi } from "vitest";
import { flagEmergencyCall, REPLY_NO_CONTACT, REPLY_PERSIST_FAILED, REPLY_WITH_CONTACT, type FlagEmergencyDeps } from "./flagEmergencyCall.ts";

const NOW = new Date("2026-12-09T10:00:00.000Z");
const input = { args: { reason: "gas smell in kitchen" }, callerNumber: "+12145550100", callerName: "Sam", userId: "u1" };
const mk = (o: Partial<FlagEmergencyDeps> = {}): FlagEmergencyDeps => ({
  now: () => NOW, onCallTarget: () => null, ruleTarget: () => "+12145550999",
  upsertCall: vi.fn(async () => ({ id: "call-1" })), handOff: vi.fn(async () => {}), ...o,
});

describe("flagEmergencyCall", () => {
  it("persists a merge-only patch, hands off once with a tenant-scoped payload, and tells the assistant to transfer", async () => {
    const d = mk();
    expect(await flagEmergencyCall(d, input)).toBe(REPLY_WITH_CONTACT);
    const patch = (d.upsertCall as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(patch).toEqual({ is_emergency: true, caller_phone: "+12145550100", caller_name: "Sam", summary: "gas smell in kitchen", escalated_to: "+12145550999", escalated_at: NOW.toISOString() });
    expect("status" in patch).toBe(false);
    expect(d.handOff).toHaveBeenCalledTimes(1);
    expect(d.handOff).toHaveBeenCalledWith({ call_id: "call-1", user_id: "u1", caller_phone: "+12145550100", caller_name: "Sam", summary: "gas smell in kitchen", issue_description: "gas smell in kitchen", contact_phone: "+12145550999" });
  });
  it("on-call person beats the configured rule in both the patch and the hand-off", async () => {
    const d = mk({ onCallTarget: () => "+12145550111" });
    await flagEmergencyCall(d, input);
    expect((d.upsertCall as ReturnType<typeof vi.fn>).mock.calls[0][0].escalated_to).toBe("+12145550111");
    expect((d.handOff as ReturnType<typeof vi.fn>).mock.calls[0][0].contact_phone).toBe("+12145550111");
  });
  it("no contact configured: flagged, no escalation columns, generic transfer reply", async () => {
    const d = mk({ ruleTarget: () => null });
    expect(await flagEmergencyCall(d, { ...input, args: {}, callerName: null })).toBe(REPLY_NO_CONTACT);
    const patch = (d.upsertCall as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(patch).toEqual({ is_emergency: true, caller_phone: "+12145550100" });
    expect((d.handOff as ReturnType<typeof vi.fn>).mock.calls[0][0]).toEqual({ call_id: "call-1", user_id: "u1", caller_phone: "+12145550100" });
  });
  it("persistence failure (null or throw) never downgrades the emergency and never hands off", async () => {
    for (const upsertCall of [vi.fn(async () => null), vi.fn(async () => { throw new Error("db"); })]) {
      const d = mk({ upsertCall });
      expect(await flagEmergencyCall(d, input)).toBe(REPLY_PERSIST_FAILED);
      expect(d.handOff).not.toHaveBeenCalled();
    }
  });
  it("a failing hand-off does not change the reply", async () => {
    const d = mk({ handOff: vi.fn(async () => { throw new Error("net"); }) });
    expect(await flagEmergencyCall(d, input)).toBe(REPLY_WITH_CONTACT);
  });
  it("the persisted row is written before the hand-off", async () => {
    const order: string[] = [];
    const d = mk({ upsertCall: async () => (order.push("upsert"), { id: "c" }), handOff: async () => { order.push("handOff"); } });
    await flagEmergencyCall(d, input);
    expect(order).toEqual(["upsert", "handOff"]);
  });
});
