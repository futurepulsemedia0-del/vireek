// Run: node --experimental-strip-types --no-warnings --test supabase/functions/_shared/call-routing/live.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { resolveLiveTransfer, type AuditRow, type Ports, type PublishedRow, type TransferInput } from "./live.ts";

const published = {
  schemaVersion: 1, timezone: "America/Chicago",
  departments: [],
  rules: [{ id: "lang", kind: "language", name: "Spanish", enabled: true, languages: ["Spanish"], target: { kind: "member", memberId: "m1", ringSeconds: 20 } }],
  fallback: { kind: "ai", ringSeconds: 20 },
};
const members = [{ id: "m1", phone: "+15125550101", languages: ["Spanish"] }];

function ports(over: Partial<Ports> = {}, row: PublishedRow | null = { published, publishedVersion: 7, liveMode: "enforce" }) {
  const audits: AuditRow[] = [];
  const p: Ports = {
    loadPublished: async () => row,
    loadMembers: async () => members,
    recordDecision: async (a) => { audits.push(a); },
    ...over,
  };
  return { p, audits };
}
const input = (o: Partial<TransferInput> = {}): TransferInput => ({
  userId: "owner-1", vapiCallId: "call-1", now: new Date("2027-07-12T15:00:00Z"), businessHours: null, holidays: null,
  emergency: false, humanRequested: true, legacyEmergencyTarget: false, legacyNumber: "+15125550000",
  loadHints: async () => ({ language: "es", departmentHint: null }), ...o,
});

test("enforce: Spanish caller is routed to the Spanish member and the decision is audited without any phone number", async () => {
  const { p, audits } = ports();
  const out = await resolveLiveTransfer(p, input());
  assert.equal(out.mode, "enforce");
  assert.deepEqual(out.resolution, { source: "config", number: "+15125550101" });
  assert.equal(audits.length, 1);
  assert.equal(audits[0].account_owner_id, "owner-1");
  assert.equal(audits[0].config_version, 7);
  assert.equal(audits[0].applied_source, "config");
  assert.equal(audits[0].differs_from_legacy, true);
  assert.equal(audits[0].language_key, "es");
  assert.ok(!JSON.stringify(audits[0]).includes("+1512"), "audit row must not contain phone numbers");
});

test("shadow: legacy number is kept, but the would-be decision is recorded", async () => {
  const { p, audits } = ports({}, { published, publishedVersion: 3, liveMode: "shadow" });
  const out = await resolveLiveTransfer(p, input());
  assert.deepEqual(out.resolution, { source: "legacy", number: "+15125550000", reason: "shadow" });
  assert.equal(audits[0].mode, "shadow");
  assert.equal(audits[0].chosen_kind, "dial");
  assert.equal(audits[0].differs_from_legacy, true);
});

test("off or no published row: nothing to say, nothing audited", async () => {
  for (const row of [null, { published, publishedVersion: 1, liveMode: "off" as const }]) {
    const { p, audits } = ports({}, row);
    const out = await resolveLiveTransfer(p, input());
    assert.equal(out.resolution, null);
    assert.equal(out.mode, "off");
    assert.equal(audits.length, 0);
  }
});

test("invalid published document falls back to legacy", async () => {
  const { p } = ports({}, { published: "garbage", publishedVersion: 1, liveMode: "enforce" });
  const out = await resolveLiveTransfer(p, input());
  assert.equal(out.resolution, null);
  assert.equal(out.error, "published_config_invalid");
});

test("a failing or hanging port never throws and never blocks past the budget", async () => {
  const boom = ports({ loadPublished: async () => { throw new Error("db down"); } });
  const a = await resolveLiveTransfer(boom.p, input());
  assert.equal(a.resolution, null);
  assert.equal(a.error, "db down");

  const hang = ports({ loadMembers: () => new Promise(() => {}) });
  const t0 = Date.now();
  const b = await resolveLiveTransfer(hang.p, input({ timeoutMs: 150 }));
  assert.equal(b.resolution, null);
  assert.equal(b.error, "routing_load_timeout");
  assert.ok(Date.now() - t0 < 1000);
});

test("audit failure or hang does not change the routing result", async () => {
  const failing = ports({ recordDecision: async () => { throw new Error("insert failed"); } });
  const a = await resolveLiveTransfer(failing.p, input());
  assert.deepEqual(a.resolution, { source: "config", number: "+15125550101" });
  const hanging = ports({ recordDecision: () => new Promise(() => {}) });
  const t0 = Date.now();
  const b = await resolveLiveTransfer(hanging.p, input());
  assert.deepEqual(b.resolution, { source: "config", number: "+15125550101" });
  assert.ok(Date.now() - t0 < 3000);
});

test("no vapi call id: routes but skips the audit row", async () => {
  const { p, audits } = ports();
  const out = await resolveLiveTransfer(p, input({ vapiCallId: null }));
  assert.equal(out.resolution?.source, "config");
  assert.equal(audits.length, 0);
});

test("holiday dates from the profile are validated before use", async () => {
  const withHoliday = { ...published, rules: [{ id: "h", kind: "holiday", name: "h", enabled: true, target: { kind: "voicemail", ringSeconds: 20 } }, ...published.rules] };
  const { p } = ports({}, { published: withHoliday, publishedVersion: 1, liveMode: "enforce" });
  const bad = await resolveLiveTransfer(p, input({ holidays: [{ date: "2027-07-12; DROP" }, { date: undefined }], humanRequested: false }));
  assert.equal(bad.decision?.matchedRuleId, "lang");
  const good = await resolveLiveTransfer(p, input({ holidays: [{ date: "2027-07-12" }], humanRequested: false }));
  assert.equal(good.decision?.matchedRuleId, "h");
  assert.deepEqual(good.resolution, { source: "config_no_transfer", kind: "voicemail" });
});

test("urgent call is never answered with no-transfer", async () => {
  const withHoliday = { ...published, rules: [{ id: "h", kind: "holiday", name: "h", enabled: true, target: { kind: "voicemail", ringSeconds: 20 } }] };
  const { p } = ports({}, { published: withHoliday, publishedVersion: 1, liveMode: "enforce" });
  const out = await resolveLiveTransfer(p, input({ holidays: [{ date: "2027-07-12" }], humanRequested: true }));
  assert.deepEqual(out.resolution, { source: "legacy", number: "+15125550000", reason: "no_human_target_for_urgent_call" });
});

test("hints are not loaded when the feature is off, and a failing hints loader keeps the legacy path", async () => {
  let called = 0;
  const off = ports({}, { published, publishedVersion: 1, liveMode: "off" });
  await resolveLiveTransfer(off.p, input({ loadHints: async () => { called++; return { language: "es", departmentHint: null }; } }));
  assert.equal(called, 0);
  const on = ports();
  const out = await resolveLiveTransfer(on.p, input({ loadHints: async () => { throw new Error("hints failed"); } }));
  assert.equal(out.resolution, null);
  assert.equal(out.error, "hints failed");
});

test("the business profile time zone wins over the flow's own zone (after-hours rule, Chicago 05:00 vs UTC 10:00)", async () => {
  const afterHours = {
    schemaVersion: 1, timezone: "UTC", departments: [],
    rules: [{ id: "ah", kind: "hours", name: "After hours", enabled: true, hoursState: "closed", target: { kind: "member", memberId: "m1", ringSeconds: 20 } }],
    fallback: { kind: "ai", ringSeconds: 20 },
  };
  const hours = { mon: { open: "08:00", close: "17:00" } };
  const now = new Date("2027-07-12T10:00:00Z"); // Monday 10:00 UTC (open) = Monday 05:00 Chicago (closed)
  const { p } = ports({}, { published: afterHours, publishedVersion: 1, liveMode: "enforce" });
  const flowZone = await resolveLiveTransfer(p, input({ businessHours: hours, now }));
  assert.deepEqual(flowZone.resolution, { source: "legacy", number: "+15125550000", reason: "no_human_target_for_urgent_call" });
  const businessZone = await resolveLiveTransfer(p, input({ businessHours: hours, now, timezone: "America/Chicago" }));
  assert.deepEqual(businessZone.resolution, { source: "config", number: "+15125550101" });
  const noZone = await resolveLiveTransfer(p, input({ businessHours: hours, now, timezone: null }));
  assert.deepEqual(noZone.resolution, flowZone.resolution);
});
