// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  BRIEFING_MAX_CHARS, buildBriefing, buildDestination, buildTransferCandidates, chooseTransferMode,
  last4, localParts, resolveLegacyScheduleTarget, sanitizeSpeech, type LegacyOnCallEntry,
} from "./plan.ts";

const P1 = "+15550000001", P2 = "+15550000002", P3 = "+15550000003", P4 = "+15550000004", P5 = "+15550000005";
// Sunday 02:30 in UTC, but still Saturday 21:30 in America/New_York (EST, no DST change on that date).
const SUN_UTC_SAT_NY = new Date("2029-01-14T02:30:00Z"); // Sun in UTC, Sat 21:30 in America/New_York

describe("localParts", () => {
  it("uses the business time zone, not UTC", () => {
    expect(localParts(SUN_UTC_SAT_NY, "UTC").weekday).toBe(0);
    expect(localParts(SUN_UTC_SAT_NY, "America/New_York").weekday).toBe(6);
    expect(localParts(SUN_UTC_SAT_NY, "America/New_York").ymd).toBe("2029-01-13");
  });
  it("falls back to UTC for an invalid or empty zone", () => {
    expect(localParts(SUN_UTC_SAT_NY, "Not/AZone").weekday).toBe(0);
    expect(localParts(SUN_UTC_SAT_NY, "").weekday).toBe(0);
    expect(localParts(SUN_UTC_SAT_NY, null).weekday).toBe(0);
  });
});

describe("resolveLegacyScheduleTarget", () => {
  const weekend: LegacyOnCallEntry[] = [
    { phone: P1, rule: { type: "weekday", days: [0, 6] } },
    { phone: P2, rule: { type: "weekday", days: [1, 2, 3, 4, 5] } },
  ];
  it("matches the weekday in the business zone", () => {
    expect(resolveLegacyScheduleTarget(weekend, SUN_UTC_SAT_NY, "America/New_York")).toBe(P1); // Saturday there
    const mondayUtcSunNy = new Date("2029-01-15T03:00:00Z"); // Mon UTC, Sun 22:00 NY
    expect(resolveLegacyScheduleTarget(weekend, mondayUtcSunNy, "UTC")).toBe(P2);
    expect(resolveLegacyScheduleTarget(weekend, mondayUtcSunNy, "America/New_York")).toBe(P1);
  });
  it("even/odd uses the local day of month", () => {
    const sched: LegacyOnCallEntry[] = [{ phone: P1, rule: { type: "even_odd", parity: "even" } }, { phone: P2, rule: { type: "even_odd", parity: "odd" } }];
    expect(resolveLegacyScheduleTarget(sched, new Date("2029-01-14T12:00:00Z"), "UTC")).toBe(P1);
    expect(resolveLegacyScheduleTarget(sched, new Date("2029-01-14T02:00:00Z"), "America/New_York")).toBe(P2); // still the 13th there
  });
  it("date_range is inclusive and compares local calendar dates", () => {
    const sched: LegacyOnCallEntry[] = [{ phone: P1, rule: { type: "date_range", start: "2029-01-13", end: "2029-01-13" } }];
    expect(resolveLegacyScheduleTarget(sched, SUN_UTC_SAT_NY, "America/New_York")).toBe(P1);
    expect(resolveLegacyScheduleTarget(sched, SUN_UTC_SAT_NY, "UTC")).toBeNull();
  });
  it("skips invalid phones, missing rules, bad shapes; first valid match wins", () => {
    const sched = [
      { phone: "5551234", rule: { type: "weekday", days: [0, 1, 2, 3, 4, 5, 6] } },
      { phone: P1 },
      null,
      { phone: P2, rule: { type: "weekday", days: "x" } },
      { phone: P3, rule: { type: "weekday", days: [0, 1, 2, 3, 4, 5, 6] } },
      { phone: P4, rule: { type: "weekday", days: [0, 1, 2, 3, 4, 5, 6] } },
    ] as unknown as LegacyOnCallEntry[];
    expect(resolveLegacyScheduleTarget(sched, SUN_UTC_SAT_NY, "UTC")).toBe(P3);
    expect(resolveLegacyScheduleTarget(null, SUN_UTC_SAT_NY, "UTC")).toBeNull();
    expect(resolveLegacyScheduleTarget([], SUN_UTC_SAT_NY, "UTC")).toBeNull();
  });
});

describe("buildTransferCandidates", () => {
  const base = { now: SUN_UTC_SAT_NY, timeZone: "UTC" as string | null };
  it("emergency order: rotation, legacy, emergency rule, forwarding", () => {
    const c = buildTransferCandidates({
      ...base, isEmergency: true, humanRequested: false,
      rotation: { memberId: "m1", phone: P1 },
      legacySchedule: [{ phone: P2, rule: { type: "weekday", days: [0] } }],
      emergencyRule: P3, humanRequestRule: P4, forwardingNumber: P5,
    });
    expect(c.map((x) => [x.source, x.phone])).toEqual([
      ["on_call_rotation", P1], ["legacy_schedule", P2], ["emergency_rule", P3], ["forwarding_number", P5],
    ]);
    expect(c[0].memberId).toBe("m1");
  });
  it("emergency + caller asked for a human keeps the human_request rule before forwarding (today's order)", () => {
    const c = buildTransferCandidates({ ...base, isEmergency: true, humanRequested: true, emergencyRule: P3, humanRequestRule: P4, forwardingNumber: P5 });
    expect(c.map((x) => x.source)).toEqual(["emergency_rule", "human_request_rule", "forwarding_number"]);
  });
  it("non-emergency never reaches the on-call person", () => {
    const c = buildTransferCandidates({
      ...base, isEmergency: false, humanRequested: true,
      rotation: { memberId: "m1", phone: P1 }, legacySchedule: [{ phone: P2, rule: { type: "weekday", days: [0] } }],
      emergencyRule: P3, humanRequestRule: P4, forwardingNumber: P5,
    });
    expect(c.map((x) => x.source)).toEqual(["human_request_rule", "forwarding_number"]);
  });
  it("human_request rule is ignored when the caller did not ask for a human", () => {
    const c = buildTransferCandidates({ ...base, isEmergency: false, humanRequested: false, humanRequestRule: P4, forwardingNumber: P5 });
    expect(c.map((x) => x.source)).toEqual(["forwarding_number"]);
  });
  it("drops invalid numbers and de-duplicates by number (first source wins)", () => {
    const c = buildTransferCandidates({
      ...base, isEmergency: true, humanRequested: false,
      rotation: { memberId: "m1", phone: "not-a-number" }, emergencyRule: P3, forwardingNumber: P3,
    });
    expect(c).toEqual([{ source: "emergency_rule", phone: P3, memberId: null }]);
  });
  it("returns an empty list when nothing valid exists (caller must not guess)", () => {
    expect(buildTransferCandidates({ ...base, isEmergency: true, humanRequested: true })).toEqual([]);
    expect(buildTransferCandidates({ ...base, isEmergency: true, humanRequested: true, forwardingNumber: "123" })).toEqual([]);
  });
});

describe("sanitizeSpeech / buildBriefing", () => {
  it("removes markup and control characters (TwiML / SSML injection)", () => {
    const s = sanitizeSpeech('Burst pipe </Say><Hangup/><Dial>+1900555</Dial> "x" & y\n\u0000', 200);
    expect(s).not.toMatch(/[<>"&\u0000\n]/);
    expect(s).toContain("Burst pipe");
  });
  it("caps length without cutting mid-word when possible", () => {
    const s = sanitizeSpeech("alpha ".repeat(100), 50);
    expect(s.length).toBeLessThanOrEqual(50);
    expect(s.endsWith("alph")).toBe(false);
  });
  it("non-strings become empty", () => {
    expect(sanitizeSpeech(undefined, 10)).toBe("");
    expect(sanitizeSpeech(42, 10)).toBe("");
  });
  it("builds an emergency briefing within the cap", () => {
    const b = buildBriefing({ isEmergency: true, callerName: "Maria Lopez", issue: "No heat, elderly resident", address: "12 Elm Street", language: "Spanish" });
    expect(b.startsWith("Vireek emergency call.")).toBe(true);
    expect(b).toContain("Maria Lopez");
    expect(b).toContain("12 Elm Street");
    expect(b.length).toBeLessThanOrEqual(BRIEFING_MAX_CHARS);
  });
  it("hostile long input stays within the cap", () => {
    const b = buildBriefing({ isEmergency: true, callerName: "A".repeat(500), issue: "B ".repeat(500), address: "C".repeat(500), language: "D".repeat(500) });
    expect(b.length).toBeLessThanOrEqual(BRIEFING_MAX_CHARS);
  });
  it("returns empty when there is no caller context at all", () => {
    expect(buildBriefing({ isEmergency: true })).toBe("");
    expect(buildBriefing({ isEmergency: false, callerName: "<>", issue: "", address: null })).toBe("");
  });
});

describe("chooseTransferMode / buildDestination / last4", () => {
  it("warm only when entitled, feature on and a briefing exists", () => {
    expect(chooseTransferMode({ warmEntitled: true, featureOn: true, briefing: "x" })).toBe("warm_message");
    expect(chooseTransferMode({ warmEntitled: false, featureOn: true, briefing: "x" })).toBe("cold");
    expect(chooseTransferMode({ warmEntitled: true, featureOn: false, briefing: "x" })).toBe("cold");
    expect(chooseTransferMode({ warmEntitled: true, featureOn: true, briefing: "" })).toBe("cold");
  });
  it("cold destination is exactly today's shape", () => {
    const d = buildDestination({ candidate: { source: "forwarding_number", phone: P1, memberId: null }, mode: "cold", briefing: "ignored", callerMessage: "One moment, connecting you now." });
    expect(d).toEqual({ type: "number", number: P1, message: "One moment, connecting you now." });
    expect("transferPlan" in d).toBe(false);
  });
  it("warm destination adds a transferPlan with the briefing", () => {
    const d = buildDestination({ candidate: { source: "on_call_rotation", phone: P1, memberId: "m1" }, mode: "warm_message", briefing: "Vireek emergency call. Connecting the caller now.", callerMessage: "Connecting you now." });
    expect(d.transferPlan).toEqual({ mode: "warm-transfer-say-message", message: "Vireek emergency call. Connecting the caller now." });
  });
  it("last4 never exposes more than four digits", () => {
    expect(last4("+15551234567")).toBe("4567");
    expect(last4("+1 (555) 123-0099")).toBe("0099");
    expect(last4("12")).toBe("12");
  });
});
