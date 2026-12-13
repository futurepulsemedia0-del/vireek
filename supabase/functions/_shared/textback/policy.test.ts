// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  DEFAULT_BODIES, DEFAULT_SETTINGS, LIMITS, OPT_OUT_LINES, TEXT_BACK_LOCALES, callbackStillNeeded, composeTextBackBody,
  decideTextBack, isE164, normalizeSettings, renderTextBackTemplate, sanitizeVar, type TextBackFacts,
} from "./policy.ts";

const NOW = new Date("2026-12-10T12:00:00Z");
const facts = (o: Partial<TextBackFacts> = {}, c: Partial<TextBackFacts["call"]> = {}): TextBackFacts => ({
  settings: DEFAULT_SETTINGS, now: NOW, phone: "+14155550123", ownNumbers: ["+14155559999"],
  call: { status: "missed", isVoicemail: false, callerKind: "human", callDatetime: "2026-12-10T11:55:00Z", bookingOutcome: null, ...c },
  laterContact: false, leadProgressed: false, ...o,
});

describe("decideTextBack", () => {
  it("sends for a fresh human missed call", () => expect(decideTextBack(facts())).toEqual({ send: true }));
  it.each([
    ["disabled", facts({ settings: { ...DEFAULT_SETTINGS, enabled: false } })],
    ["no_phone", facts({ phone: null })],
    ["invalid_phone", facts({ phone: "+123" })],
    ["own_number", facts({ phone: "+14155559999" })],
    ["ai_agent_caller", facts({}, { callerKind: "ai_agent" })],
    ["spam", facts({}, { status: "spam" })],
    ["stale_call", facts({}, { callDatetime: "2026-12-10T11:00:00Z" })],
    ["stale_call", facts({}, { callDatetime: null })],
    ["stale_call", facts({}, { callDatetime: "not-a-date" })],
    ["voicemail_excluded", facts({ settings: { ...DEFAULT_SETTINGS, includeVoicemail: false } }, { isVoicemail: true })],
    ["caller_reached", facts({ laterContact: true })],
    ["already_booked", facts({}, { bookingOutcome: "booked" })],
    ["already_booked", facts({}, { status: "booked" })],
    ["already_booked", facts({ leadProgressed: true })],
  ])("refuses with %s", (reason, f) => expect(decideTextBack(f)).toEqual({ send: false, reason }));

  it("age boundary: exactly maxAge is allowed, one second over is stale", () => {
    expect(decideTextBack(facts({}, { callDatetime: "2026-12-10T11:30:00Z" })).send).toBe(true);
    expect(decideTextBack(facts({}, { callDatetime: "2026-12-10T11:29:59Z" }))).toEqual({ send: false, reason: "stale_call" });
  });
  it("voicemail is texted when includeVoicemail is true", () => expect(decideTextBack(facts({}, { isVoicemail: true })).send).toBe(true));
  it("disabled wins over every other reason", () =>
    expect(decideTextBack(facts({ settings: { ...DEFAULT_SETTINGS, enabled: false }, phone: null }))).toEqual({ send: false, reason: "disabled" }));
});

describe("callbackStillNeeded", () => {
  it("does not require a fresh call (runs 10 min later)", () =>
    expect(callbackStillNeeded(facts({}, { callDatetime: "2026-12-09T00:00:00Z" })).send).toBe(true));
  it("stops when the caller was reached or booked", () => {
    expect(callbackStillNeeded(facts({ laterContact: true }))).toEqual({ send: false, reason: "caller_reached" });
    expect(callbackStillNeeded(facts({}, { bookingOutcome: "booked" }))).toEqual({ send: false, reason: "already_booked" });
  });
  it("respects callbackEnabled=false", () =>
    expect(callbackStillNeeded(facts({ settings: { ...DEFAULT_SETTINGS, callbackEnabled: false } }))).toEqual({ send: false, reason: "disabled" }));
});

describe("normalizeSettings", () => {
  it("null row = defaults", () => expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS));
  it("clamps and rejects junk", () => {
    const s = normalizeSettings({ cooldown_minutes: 99999, max_age_minutes: -5, locale: "xx", enabled: "yes", body: "  hi\r\nthere  " });
    expect(s.cooldownMinutes).toBe(LIMITS.cooldownMinutes.max);
    expect(s.maxAgeMinutes).toBe(LIMITS.maxAgeMinutes.min);
    expect(s.locale).toBe("en");
    expect(s.enabled).toBe(true);
    expect(s.body).toBe("hi there");
  });
  it("caps the body", () => expect(normalizeSettings({ body: "a".repeat(999) }).body).toHaveLength(LIMITS.bodyMaxChars));
  it("empty body becomes null", () => expect(normalizeSettings({ body: "   " }).body).toBeNull());
});

describe("message composition", () => {
  const vars = { business_name: "Acme Plumbing", customer_name: "Sam" };
  it("has a default body and opt-out line in all 9 locales, each with the placeholder / STOP keyword", () => {
    expect(TEXT_BACK_LOCALES).toHaveLength(9);
    for (const l of TEXT_BACK_LOCALES) {
      expect(DEFAULT_BODIES[l]).toContain("{{business_name}}");
      expect(OPT_OUT_LINES[l]).toContain("STOP");
    }
  });
  it("tenant body > step body > localized default", () => {
    const s = { ...DEFAULT_SETTINGS, includeBookingLink: false, appendOptOut: false };
    expect(composeTextBackBody({ settings: { ...s, body: "Custom {{business_name}}" }, stepBody: "Step", vars, bookingLink: null })).toBe("Custom Acme Plumbing");
    expect(composeTextBackBody({ settings: s, stepBody: "Step body", vars, bookingLink: null })).toBe("Step body");
    expect(composeTextBackBody({ settings: s, stepBody: null, vars, bookingLink: null })).toContain("Acme Plumbing");
  });
  it("opt-out is last, link before it", () => {
    const out = composeTextBackBody({ settings: DEFAULT_SETTINGS, stepBody: null, vars, bookingLink: "https://x.test/book/a-b?src=text_back&rl=abc" });
    expect(out.endsWith(OPT_OUT_LINES.en)).toBe(true);
    expect(out.indexOf("https://x.test")).toBeGreaterThan(0);
    expect(out.indexOf("https://x.test")).toBeLessThan(out.indexOf("STOP"));
  });
  it("link is omitted when the setting is off", () =>
    expect(composeTextBackBody({ settings: { ...DEFAULT_SETTINGS, includeBookingLink: false }, stepBody: null, vars, bookingLink: "https://x.test/l" })).not.toContain("https://x.test"));
  it("never exceeds the total cap and never truncates the opt-out line", () => {
    const out = composeTextBackBody({ settings: { ...DEFAULT_SETTINGS, body: "word ".repeat(200) }, stepBody: null, vars, bookingLink: "https://x.test/book/" + "a".repeat(60) });
    expect(out.length).toBeLessThanOrEqual(LIMITS.totalMaxChars);
    expect(out.endsWith(OPT_OUT_LINES.en)).toBe(true);
  });
  it("untrusted variables cannot inject links, newlines or placeholders", () => {
    const evil = "Bob\n http://evil.test/x {{business_name}} <script>";
    expect(sanitizeVar(evil)).not.toMatch(/[:/<>{}\n]/);
    const out = renderTextBackTemplate("Hi {{customer_name}} {{secret}} from {{business_name}}", { customer_name: evil, business_name: "Acme", secret: "TOP" });
    expect(out).not.toContain("TOP");
    expect(out).not.toContain("evil.test/");
    expect(out).not.toContain("{{");
  });
  it("falls back to a neutral business name", () =>
    expect(composeTextBackBody({ settings: { ...DEFAULT_SETTINGS, appendOptOut: false }, stepBody: null, vars: { business_name: "" }, bookingLink: null })).toContain("our team"));
  it("strips bidi/control characters", () => expect(sanitizeVar("A\u202EB\u0007C")).toBe("ABC"));
});

describe("isE164", () => {
  it.each([["+14155550123", true], ["14155550123", false], ["+0123456789", false], ["+1415", false], [null, false]])("%s", (v, ok) =>
    expect(isE164(v as string | null)).toBe(ok));
});
