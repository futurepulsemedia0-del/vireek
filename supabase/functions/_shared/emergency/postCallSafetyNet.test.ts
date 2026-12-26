import { describe, expect, it } from "vitest";
import { callerTurns, detectPostCallEmergency } from "./postCallSafetyNet.ts";

const msgs = (...m: Array<[string, string]>) => ({ artifact: { messages: m.map(([role, message]) => ({ role, message })) } });

describe("postCallSafetyNet", () => {
  it("flags a hazard stated by the caller", () => {
    const v = detectPostCallEmergency(msgs(["bot", "How can I help?"], ["user", "I smell gas in the kitchen"]));
    expect(v.emergency).toBe(true);
    expect(v.flags).toContain("gas_odor");
    expect(v.turnsScanned).toBe(1);
  });
  it("ignores agent turns that only mention the hazard", () => {
    const v = detectPostCallEmergency(msgs(["bot", "If you smell gas, leave the house and call 911"], ["user", "ok thanks, I want a furnace tune-up"]));
    expect(v.emergency).toBe(false);
  });
  it("accepts content as well as message, and role user only", () => {
    const m = { artifact: { messages: [{ role: "user", content: "water is pouring from the ceiling" }, { role: "assistant", message: "gas smell fire" }, { role: "system", message: "fire" }] } };
    expect(callerTurns(m)).toEqual(["water is pouring from the ceiling"]);
    expect(detectPostCallEmergency(m).emergency).toBe(true);
  });
  it("does not flag benign caller turns (existing false-positive guards still apply)", () => {
    for (const t of ["how much for a flood light install", "I don't smell any gas, just want a quote", "gas furnace tune-up please", "what are your hours"]) {
      expect(detectPostCallEmergency(msgs(["user", t])).emergency, t).toBe(false);
    }
  });
  it("does not join turns: a hazard split across two turns is not synthesised", () => {
    const v = detectPostCallEmergency(msgs(["user", "I smell something funny"], ["user", "we need a gas furnace tune-up"]));
    expect(v.emergency).toBe(false);
  });
  it("returns a quiet verdict for missing or malformed input", () => {
    for (const x of [null, undefined, 5, "x", {}, { artifact: null }, { artifact: { messages: "no" } }, { artifact: { messages: [null, 3, { role: "user" }] } }]) {
      expect(detectPostCallEmergency(x)).toEqual({ emergency: false, flags: [], rules: [], turnsScanned: 0 });
    }
  });
  it("is bounded", () => {
    const many = Array.from({ length: 1000 }, () => ["user", "hello"] as [string, string]);
    expect(detectPostCallEmergency(msgs(...many)).turnsScanned).toBe(400);
    expect(callerTurns(msgs(["user", "a".repeat(5000)]))[0].length).toBe(1000);
  });
});
