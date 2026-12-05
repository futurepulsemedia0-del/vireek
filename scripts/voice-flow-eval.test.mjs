// node --test scripts/voice-flow-eval.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runBookingCase, runDuplicateCase, scoreBooking, scoreDuplicates, evaluateGates, compareBaseline, verifyManifest, sha256Of } from "../eval/voice-flows/lib.mjs";

const read = (f) => readFileSync(new URL(`../eval/voice-flows/${f}`, import.meta.url), "utf8");
const booking = JSON.parse(read("datasets/booking.v1.json")).cases;

test("committed datasets match the manifest (version, hash, case count, unique ids)", () => {
  const manifest = JSON.parse(read("manifest.json"));
  const files = new Map(manifest.datasets.map((d) => [d.file, read(d.file)]));
  assert.deepEqual(verifyManifest(manifest, files), []);
});

test("manifest check fails when a dataset is edited without a version bump + re-hash", () => {
  const manifest = JSON.parse(read("manifest.json"));
  const files = new Map(manifest.datasets.map((d) => [d.file, read(d.file)]));
  files.set(manifest.datasets[0].file, files.get(manifest.datasets[0].file).replace('"offered": true', '"offered": false'));
  assert.ok(verifyManifest(manifest, files).some((p) => p.includes("changed without a manifest update")));
});

test("a wrong expectation is scored as a failure, and a false offer breaks the zero-tolerance gate", () => {
  const holiday = booking.find((c) => c.id === "bk-008");
  const wrong = { ...holiday, expect: { offered: true } }; // pretend the golden label says a holiday slot should be offered
  const row = runBookingCase(wrong);
  assert.equal(row.offeredOk, false);
  const m = scoreBooking([runBookingCase(booking[0]), { ...row, expectedOffered: false, offered: true, offeredOk: false }]);
  assert.ok(evaluateGates({ ...m, bookingReasonAccuracy: 1, bookingTechnicianAccuracy: 1, duplicateDetectionAccuracy: 1 }).some((g) => g.startsWith("bookingFalseOfferRate")));
});

test("gates treat missing metrics as failures, not passes", () => {
  assert.ok(evaluateGates({}).length > 0);
});

test("baseline comparison flags drops in quality metrics and rises in error-rate metrics only", () => {
  assert.equal(compareBaseline({ bookingDecisionAccuracy: 0.9 }, { bookingDecisionAccuracy: 1 }).length, 1);
  assert.equal(compareBaseline({ bookingFalseOfferRate: 0.1 }, { bookingFalseOfferRate: 0 }).length, 1);
  assert.equal(compareBaseline({ bookingDecisionAccuracy: 1, bookingFalseOfferRate: 0 }, { bookingDecisionAccuracy: 0.9, bookingFalseOfferRate: 0.1 }).length, 0);
});

test("duplicate detection scoring", () => {
  const rows = JSON.parse(read("datasets/booking-idempotency.v1.json")).cases.map(runDuplicateCase);
  assert.equal(scoreDuplicates(rows).duplicateDetectionAccuracy, 1);
  assert.equal(sha256Of("x").length, 64);
});
