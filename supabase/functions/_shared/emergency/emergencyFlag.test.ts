import { describe, expect, it } from "vitest";
import { buildEmergencyFlag, MAX_REASON_CHARS } from "./emergencyFlag.ts";

const base = { args: {}, callerNumber: null, callerName: null, onCallTarget: null, ruleTarget: null, nowIso: "2026-12-09T00:00:00.000Z" };

describe("buildEmergencyFlag", () => {
  it("never writes status and never writes nulls over existing data", () => {
    const { patch } = buildEmergencyFlag(base);
    expect(patch).toEqual({ is_emergency: true });
    expect("status" in patch).toBe(false);
  });
  it("includes only the values that are present", () => {
    const { patch } = buildEmergencyFlag({ ...base, args: { reason: " gas smell " }, callerNumber: "+12145550100", callerName: "Sam" });
    expect(patch).toEqual({ is_emergency: true, caller_phone: "+12145550100", caller_name: "Sam", summary: "gas smell" });
  });
  it("on-call target wins over the rule; rule is the fallback; none leaves escalation columns untouched", () => {
    expect(buildEmergencyFlag({ ...base, onCallTarget: "+1A", ruleTarget: "+1B" }).escalationTarget).toBe("+1A");
    const r = buildEmergencyFlag({ ...base, ruleTarget: "+1B" });
    expect(r.escalationTarget).toBe("+1B");
    expect(r.patch).toMatchObject({ escalated_to: "+1B", escalated_at: base.nowIso });
    const none = buildEmergencyFlag(base);
    expect("escalated_to" in none.patch || "escalated_at" in none.patch).toBe(false);
  });
  it("reason: falls back to description when reason is blank, caps length, ignores non-strings", () => {
    expect(buildEmergencyFlag({ ...base, args: { reason: "   ", description: "water everywhere" } }).reason).toBe("water everywhere");
    expect(buildEmergencyFlag({ ...base, args: { reason: "x".repeat(2000) } }).reason).toHaveLength(MAX_REASON_CHARS);
    for (const bad of [5, null, {}, [], true]) expect(buildEmergencyFlag({ ...base, args: { reason: bad, description: bad } }).reason).toBeNull();
  });
  it("is_emergency is always true", () => {
    expect(buildEmergencyFlag({ ...base, args: { is_emergency: false } }).patch.is_emergency).toBe(true);
  });
});
