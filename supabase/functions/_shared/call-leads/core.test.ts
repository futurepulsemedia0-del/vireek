import { describe, expect, it } from "vitest";
import { groundLeadFields, liveToolReply, normalizeLeadFields, shouldCaptureAfterCall, type PostCallSignals } from "./core.ts";
import { getToolSpec, sanitizeArgs } from "../voice-security/toolPolicy.ts";

const base: PostCallSignals = {
  callKind: "inbound", alreadyCaptured: false, intent: "quote_request", bookingOutcome: "not_booked",
  leadScore: 70, durationSeconds: 90, transcript: "User: my sink leaks", problem: "Sink leak",
};

describe("normalizeLeadFields", () => {
  it("drops placeholders, non-strings and implausible phones, and caps length", () => {
    const f = normalizeLeadFields({ caller_name: "Unknown", callback_phone: "123", service_address: 42, problem: "x".repeat(900) });
    expect(f).toMatchObject({ name: null, phone: null, address: null });
    expect(f.problem).toHaveLength(500);
  });
  it("accepts live tool argument names", () => {
    expect(normalizeLeadFields({ name: " Ann\u200B Lee ", phone: "+1 612 555 0190" })).toMatchObject({ name: "Ann Lee", phone: "+1 612 555 0190" });
  });
});

describe("groundLeadFields", () => {
  const transcript = "User: I'm Lena Ortiz, 40 Cedar Street, call 612 555 0190";
  it("keeps what was said", () => {
    const f = { name: "Lena Ortiz", phone: "+16125550190", address: "40 Cedar Street", problem: "Drain" };
    expect(groundLeadFields(f, transcript)).toEqual(f);
  });
  it("drops invented name, phone and address", () => {
    const f = { name: "John Smith", phone: "+19998887777", address: "77 Oak Avenue", problem: "Drain" };
    expect(groundLeadFields(f, transcript)).toEqual({ name: null, phone: null, address: null, problem: "Drain" });
  });
});

describe("shouldCaptureAfterCall", () => {
  it.each<[string, Partial<PostCallSignals>, boolean]>([
    ["new enquiry", {}, true],
    ["outbound", { callKind: "outbound" }, false],
    ["spam", { intent: "spam" }, false],
    ["reschedule", { intent: "reschedule" }, false],
    ["already scheduled", { bookingOutcome: "already_scheduled" }, false],
    ["booked", { bookingOutcome: "booked", intent: "reschedule" }, true],
    ["no problem and low score", { problem: null, leadScore: 10 }, false],
    ["AI down, real conversation", { intent: null, problem: null }, true],
    ["AI down, hang-up", { intent: null, durationSeconds: 5 }, false],
    ["live capture is enriched", { alreadyCaptured: true, intent: "complaint" }, true],
  ])("%s", (_n, patch, expected) => {
    expect(shouldCaptureAfterCall({ ...base, ...patch })).toBe(expected);
  });
});

describe("capture_lead tool policy", () => {
  it("is inbound-only, write-only and strips unknown arguments", () => {
    const spec = getToolSpec("capture_lead");
    expect(spec?.kinds).toEqual(["inbound"]);
    const r = sanitizeArgs(spec!.args, { name: "Ann", user_id: "x", stage: "won" }, Date.now());
    expect(r.args).toEqual({ name: "Ann" });
  });
  it("never echoes stored values", () => {
    expect(liveToolReply("created", ["address"])).toContain("Still missing: address");
    expect(liveToolReply("skipped", [])).toContain("could not be saved");
  });
});
