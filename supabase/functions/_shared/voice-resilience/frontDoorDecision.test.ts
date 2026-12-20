import { describe, expect, it } from "vitest";
import { DECISION_REASONS, decideRoute, rejectReasonFor } from "./frontDoorDecision";

describe("rejectReasonFor", () => {
  it("lookup failure wins over everything", () => {
    expect(rejectReasonFor({ status: "active" }, true)).toBe("number_lookup_failed");
    expect(rejectReasonFor(null, true)).toBe("number_lookup_failed");
  });
  it("unknown number", () => expect(rejectReasonFor(null, false)).toBe("number_unknown"));
  it("released number", () => expect(rejectReasonFor({ status: "released" }, false)).toBe("number_released"));
  it.each(["active", "pending", "porting_in", "porting_out", ""])("routable status %j", (s) => {
    expect(rejectReasonFor({ status: s }, false)).toBeNull();
  });
});

describe("decideRoute", () => {
  const base = { levelSource: "platform", sipConfigured: true, chaosEngineDown: false } as const;
  it.each([0, 1] as const)("level %i with SIP goes to the engine", (level) => {
    expect(decideRoute({ ...base, level })).toEqual({ route: "engine", level, reason: "engine" });
  });
  it("engine levels without SIP are served as L2", () => {
    expect(decideRoute({ ...base, level: 0, sipConfigured: false })).toEqual({ route: "degraded", level: 2, reason: "engine_sip_unset" });
  });
  it("chaos engine_down is served as L2 and takes precedence over missing SIP", () => {
    expect(decideRoute({ ...base, level: 1, chaosEngineDown: true, sipConfigured: false })).toEqual({ route: "degraded", level: 2, reason: "engine_chaos" });
  });
  it.each([2, 3, 4] as const)("level %i keeps its level; source decides the reason", (level) => {
    expect(decideRoute({ ...base, level })).toEqual({ route: "degraded", level, reason: "ladder_level" });
    expect(decideRoute({ ...base, level, levelSource: "org_forced" })).toEqual({ route: "degraded", level, reason: "org_forced_level" });
  });
  it("never returns L0/L1 for a degraded route and never drops below L2", () => {
    for (const level of [0, 1, 2, 3, 4] as const) for (const sip of [true, false]) for (const chaos of [true, false]) {
      const d = decideRoute({ ...base, level, sipConfigured: sip, chaosEngineDown: chaos });
      if (d.route === "degraded") expect(d.level).toBeGreaterThanOrEqual(2);
      expect(DECISION_REASONS).toContain(d.reason);
    }
  });
});
