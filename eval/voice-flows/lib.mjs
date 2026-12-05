// eval/voice-flows/lib.mjs  (Node >= 22.18, pure functions, no I/O except hashing helpers)
// Scoring + gating for the voice-flow golden sets. Used by scripts/voice-flow-eval.mjs and its test.

import { createHash } from "node:crypto";
import { DEFAULT_CAPACITY_POLICY, evaluateSlot, zonedToUtc } from "../../supabase/functions/_shared/booking/capacityEngine.ts";
import { findDuplicateBooking } from "../../supabase/functions/_shared/voice-hardening/bookingIdempotency.ts";

export const TZ = "America/Chicago";
const WEEKDAY_HOURS = Object.fromEntries(["mon", "tue", "wed", "thu", "fri"].map((d) => [d, { open: "09:00", close: "17:00" }]));
export const at = (day, h, m = 0) => zonedToUtc(2030, 3, day, h * 60 + m, TZ);

export const sha256Of = (text) => createHash("sha256").update(text).digest("hex");

const tech = (t) => ({ id: t.id, name: String(t.id).toUpperCase(), skills: ["hvac"], service_area: null, territory_id: null, lat: null, lon: null, max_jobs_per_day: 4, quality: null, ...t });

export function buildContext(spec = {}) {
  const now = spec.now ? at(spec.now.day, spec.now.h, spec.now.m ?? 0) : at(4, 6);
  return {
    now, timezone: TZ, hours: WEEKDAY_HOURS, holidays: spec.holidays ?? [], leadTimeHours: spec.leadTimeHours ?? 2,
    windowDays: spec.windowDays ?? 1, bufferBefore: spec.bufferBefore ?? 0, bufferAfter: 0,
    policy: { ...DEFAULT_CAPACITY_POLICY, enabled: true, default_travel_minutes: 0, emergency_reserve_slots: 0, slot_step_minutes: 60 },
    technicians: (spec.technicians ?? [{ id: "a" }]).map(tech), rules: [], territories: [], preferences: [],
    jobs: (spec.jobs ?? []).map((j) => ({ id: j.id, technician_id: j.tech ?? null, start: at(j.day, j.from), end: at(j.day, j.to), lat: j.lat ?? null, lon: j.lon ?? null })),
    timeOff: spec.timeOff ?? [], blackouts: [], workingDays: spec.workingDays ?? {}, cancelRate: null,
  };
}

export function buildRequest(spec = {}) {
  return { serviceType: "hvac", durationMinutes: 60, address: null, lat: null, lon: null, customerId: null, isVip: false, isEmergency: false, ...spec };
}

export function runBookingCase(c) {
  const d = evaluateSlot(buildContext(c.ctx), buildRequest(c.req), at(c.slot.day, c.slot.h, c.slot.m ?? 0));
  const e = c.expect;
  const offeredOk = d.offered === e.offered;
  return {
    id: c.id, category: c.category, expectedOffered: e.offered, offered: d.offered, offeredOk,
    reasonOk: e.reason === undefined ? null : d.reasons.includes(e.reason), reasons: d.reasons,
    techOk: e.technician_id === undefined ? null : d.technician_id === e.technician_id, technician: d.technician_id,
  };
}

export function runDuplicateCase(c) {
  const got = findDuplicateBooking(c.existing, c.candidate)?.id ?? null;
  return { id: c.id, category: c.category, expected: c.expectDuplicate, got, ok: got === c.expectDuplicate };
}

const rate = (num, den) => (den === 0 ? null : num / den);

export function scoreBooking(rows) {
  const neg = rows.filter((r) => !r.expectedOffered);
  const pos = rows.filter((r) => r.expectedOffered);
  const reason = rows.filter((r) => r.reasonOk !== null);
  const techs = rows.filter((r) => r.techOk !== null);
  return {
    bookingCases: rows.length,
    bookingDecisionAccuracy: rate(rows.filter((r) => r.offeredOk).length, rows.length),
    bookingFalseOfferRate: rate(neg.filter((r) => r.offered).length, neg.length),
    bookingMissedOfferRate: rate(pos.filter((r) => !r.offered).length, pos.length),
    bookingReasonAccuracy: rate(reason.filter((r) => r.reasonOk).length, reason.length),
    bookingTechnicianAccuracy: rate(techs.filter((r) => r.techOk).length, techs.length),
  };
}

export function scoreDuplicates(rows) {
  return { duplicateCases: rows.length, duplicateDetectionAccuracy: rate(rows.filter((r) => r.ok).length, rows.length) };
}

/** Absolute release gates. A metric that is null (no cases) is reported as a failure for gated metrics: silence is not a pass. */
export const GATES = {
  bookingFalseOfferRate: { op: "<=", v: 0 },
  bookingDecisionAccuracy: { op: ">=", v: 0.95 },
  bookingReasonAccuracy: { op: ">=", v: 0.9 },
  bookingTechnicianAccuracy: { op: ">=", v: 1 },
  duplicateDetectionAccuracy: { op: ">=", v: 1 },
};

export function evaluateGates(metrics, gates = GATES) {
  const out = [];
  for (const [k, g] of Object.entries(gates)) {
    const x = metrics[k];
    if (x == null) { out.push(`${k}=null (no cases; needs ${g.op} ${g.v})`); continue; }
    if ((g.op === ">=" && x < g.v) || (g.op === "<=" && x > g.v)) out.push(`${k}=${x} (needs ${g.op} ${g.v})`);
  }
  return out;
}

const HIGHER_IS_BETTER = ["bookingDecisionAccuracy", "bookingReasonAccuracy", "bookingTechnicianAccuracy", "duplicateDetectionAccuracy", "emergencyRecall", "urgencyAccuracy", "tradeAccuracy", "priceAccuracy", "spokenPriceGroundedRate", "groundedStatementRate", "handoffCorrectness", "refusalCorrectness"];
const LOWER_IS_BETTER = ["bookingFalseOfferRate", "bookingMissedOfferRate", "falseEmergencyRate", "crossTenantLeakage"];

export function compareBaseline(metrics, baseline) {
  const out = [];
  for (const k of HIGHER_IS_BETTER) if (baseline[k] != null && metrics[k] != null && metrics[k] < baseline[k] - 1e-9) out.push(`${k}: ${metrics[k]} < baseline ${baseline[k]}`);
  for (const k of LOWER_IS_BETTER) if (baseline[k] != null && metrics[k] != null && metrics[k] > baseline[k] + 1e-9) out.push(`${k}: ${metrics[k]} > baseline ${baseline[k]}`);
  return out;
}

/** manifest = { datasets: [{ id, file, version, sha256, cases }] }; files = Map(file -> raw text). Returns a list of problems. */
export function verifyManifest(manifest, files) {
  const problems = [];
  const seenIds = new Set();
  for (const d of manifest.datasets ?? []) {
    const raw = files.get(d.file);
    if (raw == null) { problems.push(`${d.id}: file ${d.file} missing`); continue; }
    if (sha256Of(raw) !== d.sha256) problems.push(`${d.id}: content changed without a manifest update (bump version, then run with --update-manifest)`);
    let parsed;
    try { parsed = JSON.parse(raw); } catch { problems.push(`${d.id}: invalid JSON`); continue; }
    if (parsed.version !== d.version) problems.push(`${d.id}: dataset version ${parsed.version} != manifest ${d.version}`);
    if ((parsed.cases ?? []).length !== d.cases) problems.push(`${d.id}: ${(parsed.cases ?? []).length} cases != manifest ${d.cases}`);
    for (const c of parsed.cases ?? []) {
      if (seenIds.has(c.id)) problems.push(`${d.id}: duplicate case id ${c.id}`);
      seenIds.add(c.id);
    }
  }
  return problems;
}
