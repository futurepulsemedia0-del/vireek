// De-identification + evidence package tests. Run:
//   node --experimental-strip-types --no-warnings --test supabase/functions/_shared/results-plan/deidentify.test.mjs
// Executes the real TypeScript modules on synthetic ledger rows. The SQL migration and edge function are only checked STATICALLY (names starting "STATIC").

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import {
  assertNoPersonalData, canonicalJson, derivePseudonymKey, deidentifyRows, DeidentificationError, keyKind, pseudonym, toMinute, K_MIN,
} from "./deidentify.ts";
import { buildPackage, verifyPackage, isContiguous } from "./evidencePackage.ts";
import { verify as scriptVerify } from "../../../../scripts/trust/verify-evidence-package.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(resolve(here, rel), "utf8");
const SECRET = "x".repeat(40);
const EXPORT_A = "11111111-1111-4111-8111-111111111111";
const EXPORT_B = "22222222-2222-4222-8222-222222222222";
const JOB = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CALL = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TENANT = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const h = (n) => createHash("sha256").update(String(n)).digest("hex");

function chain(n, mk) {
  const rows = []; let prev = "0".repeat(64);
  for (let i = 1; i <= n; i++) {
    const hash = h(`row${i}`);
    rows.push({ seq: i, job_id: JOB, event_type: "qualified", idempotency_key: `qualified:${JOB}`, rule_version: "rp-rules-v1", evidence: mk ? mk(i) : {}, prev_hash: prev, hash, created_at: `2026-03-01T10:15:${String(i % 60).padStart(2, "0")}.123456+00:00` });
    prev = hash;
  }
  return rows;
}
const dirty = (i) => ({
  call_id: CALL, call_at: "2026-03-01T09:58:41.999Z", job_created_at: "2026-03-01T10:14:03Z", channel: "call", recording_available: true,
  transcript_excerpt_sha256: h("transcript"), job_type: "water heater", billing_level: "completed", billed_at_level: "completed", via_fallback: false, level: "completed",
  reasons: [], crm_job_id: null,
  customer_name: "Jane Doe", customer_phone: "+1 612 555 0188", email: "jane@example.com", why: "Call from 61 Cedar Lane, ask for Jane",
});

describe("de-identification", () => {
  test("pseudonyms: stable inside an export, different across exports, never the raw id", async () => {
    const a = await derivePseudonymKey(SECRET, EXPORT_A), b = await derivePseudonymKey(SECRET, EXPORT_B);
    const p1 = await pseudonym(a, "job", JOB), p2 = await pseudonym(a, "job", JOB.toUpperCase()), p3 = await pseudonym(b, "job", JOB);
    assert.equal(p1, p2); assert.notEqual(p1, p3); assert.ok(!p1.includes(JOB.slice(0, 8))); assert.match(p1, /^job_[0-9a-f]{24}$/);
    assert.notEqual(await pseudonym(a, "job", JOB), await pseudonym(a, "call", JOB)); // kind separates domains
  });
  test("rejects a weak secret and a malformed export id", async () => {
    await assert.rejects(() => derivePseudonymKey("short", EXPORT_A), DeidentificationError);
    await assert.rejects(() => derivePseudonymKey(SECRET, "not-a-uuid"), DeidentificationError);
  });
  test("direct identifiers and free text never reach the output", async () => {
    const key = await derivePseudonymKey(SECRET, EXPORT_A);
    const rep = await deidentifyRows(chain(6, dirty), key);
    const text = JSON.stringify(rep.rows);
    for (const needle of ["Jane", "jane@example.com", "555 0188", "Cedar", JOB, CALL, TENANT, h("transcript")]) assert.ok(!text.includes(needle), `leaked: ${needle}`);
    assert.ok(!text.includes("idempotency_key") && !text.includes("user_id") && !text.includes('"job_id"'));
    assert.equal(rep.rows[0].evidence.transcript_hash_present, true);
    assert.equal(rep.rows[0].key_kind, "qualified");
    for (const f of ["customer_name", "customer_phone", "email", "why", "crm_job_id"]) assert.ok(f in rep.droppedFields, `${f} should be counted as dropped`);
  });
  test("unknown evidence keys are dropped by default (allowlist, not blocklist)", async () => {
    const key = await derivePseudonymKey(SECRET, EXPORT_A);
    const rep = await deidentifyRows(chain(1, () => ({ brand_new_field: "secret stuff", level: "booked" })), key);
    assert.deepEqual(rep.rows[0].evidence, { level: "booked" });
    assert.equal(rep.droppedFields.brand_new_field, 1);
  });
  test("timestamps are cut to the minute and structure is preserved", async () => {
    const key = await derivePseudonymKey(SECRET, EXPORT_A);
    const [r] = (await deidentifyRows(chain(1, dirty), key)).rows;
    assert.equal(r.at, "2026-03-01T10:15Z"); assert.equal(r.evidence.call_at, "2026-03-01T09:58Z"); assert.equal(toMinute("garbage"), null);
    assert.match(r.evidence.call_ref, /^call_[0-9a-f]{24}$/); assert.match(r.job_ref, /^job_[0-9a-f]{24}$/);
  });
  test("malformed values are discarded and counted, not copied", async () => {
    const key = await derivePseudonymKey(SECRET, EXPORT_A);
    const rep = await deidentifyRows(chain(1, () => ({ channel: "carrier pigeon", level: "Jane", amount_cents: 1.5, call_id: "not-a-uuid", bound_by: "call me at 6125550188", currency: "usd", reasons: ["ok_reason", "has space"] })), key);
    assert.deepEqual(rep.rows[0].evidence, {}); assert.ok(rep.invalidValues >= 7);
  });
  test("job_type: free text with digits or odd shape becomes 'other'; rare types are folded (k threshold)", async () => {
    const key = await derivePseudonymKey(SECRET, EXPORT_A);
    const rows = chain(K_MIN + 2, (i) => ({ job_type: i <= K_MIN ? "drain cleaning" : i === K_MIN + 1 ? "Mrs Smith 61 Cedar Lane 55410" : "rare job" }));
    const rep = await deidentifyRows(rows, key);
    const types = rep.rows.map((r) => r.evidence.job_type);
    assert.equal(types.filter((t) => t === "drain cleaning").length, K_MIN);
    assert.equal(types[K_MIN], "other"); assert.equal(types[K_MIN + 1], "other"); assert.equal(rep.suppressedJobTypes, 1);
  });
  test("final scan fails closed on emails, phone numbers, raw UUIDs and forbidden keys", () => {
    assert.throws(() => assertNoPersonalData({ a: "reach me jane@example.com" }), DeidentificationError);
    assert.throws(() => assertNoPersonalData({ a: "+1 (612) 555-0188" }), DeidentificationError);
    assert.throws(() => assertNoPersonalData([{ a: JOB }]), DeidentificationError);
    assert.throws(() => assertNoPersonalData({ user_id: "x" }), DeidentificationError);
    assert.doesNotThrow(() => assertNoPersonalData({ hash: h(1), at: "2026-03-01T10:15Z", ref: "job_0123456789abcdef01234567" }));
  });
  test("rejects rows with broken hashes or timestamps instead of exporting them", async () => {
    const key = await derivePseudonymKey(SECRET, EXPORT_A);
    await assert.rejects(() => deidentifyRows([{ ...chain(1)[0], hash: "zz" }], key), DeidentificationError);
    await assert.rejects(() => deidentifyRows([{ ...chain(1)[0], created_at: "nope" }], key), DeidentificationError);
  });
  test("keyKind keeps only a safe prefix", () => {
    assert.equal(keyKind("qualified:abc"), "qualified"); assert.equal(keyKind("cust-confirm:abc"), "cust-confirm"); assert.equal(keyKind("6125550188:x"), "other");
  });
});

describe("evidence package", () => {
  const att = { ok: true, checked: 6, first_bad_seq: null, at: "2026-03-02T00:00:00.000Z" };
  async function pkg(n = 6) {
    const key = await derivePseudonymKey(SECRET, EXPORT_A);
    return buildPackage({ exportId: EXPORT_A, generatedAt: "2026-03-02T00:00:00.000Z", report: await deidentifyRows(chain(n, dirty), key), attestation: att, kMin: K_MIN, methodDocument: "docs/methodology/outcome-verification.md" });
  }
  test("a fresh package verifies in the library and in the standalone script, and both agree", async () => {
    const p = await pkg(); const r = await verifyPackage(p);
    assert.deepEqual(r, { ok: true, problems: [] }); assert.deepEqual(scriptVerify(JSON.parse(JSON.stringify(p))), []);
    assert.equal(p.manifest.row_count, 6); assert.equal(p.manifest.head_hash, h("row6")); assert.equal(p.manifest.first_prev_hash, "0".repeat(64));
  });
  test("any tampering is detected by both verifiers", async () => {
    const mutations = {
      editedRow: (p) => { p.rows[2].evidence.level = "paid"; },
      deletedRow: (p) => { p.rows.splice(3, 1); },
      reordered: (p) => { [p.rows[1], p.rows[2]] = [p.rows[2], p.rows[1]]; },
      brokenLink: (p) => { p.rows[3].prev_hash = h("other"); },
      badAttestation: (p) => { p.manifest.chain_attestation.ok = false; },
      badHead: (p) => { p.manifest.head_hash = h("x"); },
    };
    for (const [name, mutate] of Object.entries(mutations)) {
      const p = JSON.parse(JSON.stringify(await pkg())); mutate(p);
      assert.equal((await verifyPackage(p)).ok, false, `lib missed ${name}`); assert.ok(scriptVerify(p).length > 0, `script missed ${name}`);
    }
  });
  test("empty ledger produces a valid empty package; slices keep their first_prev_hash", async () => {
    const e = await pkg(0); assert.equal(e.manifest.head_hash, null); assert.equal((await verifyPackage(e)).ok, true);
    const key = await derivePseudonymKey(SECRET, EXPORT_A);
    const slice = await buildPackage({ exportId: EXPORT_A, generatedAt: "t", report: await deidentifyRows(chain(6, dirty).slice(2), key), attestation: att, kMin: K_MIN, methodDocument: "m" });
    assert.equal(slice.manifest.first_seq, 3); assert.equal(slice.manifest.first_prev_hash, h("row2")); assert.equal((await verifyPackage(slice)).ok, true);
  });
  test("canonical JSON is key-order independent; contiguity helper detects gaps", async () => {
    assert.equal(canonicalJson({ b: 1, a: [2, { d: 1, c: 2 }] }), canonicalJson({ a: [2, { c: 2, d: 1 }], b: 1 }));
    const p = await pkg(); p.rows.splice(2, 1); assert.equal(isContiguous(p.rows), false);
  });
  test("whole serialized package contains no personal data", async () => {
    const serialized = JSON.parse(JSON.stringify(await pkg()));
    // export_id is a random per-export UUID, not personal data; everything else in the package must be clean.
    const { export_id, generated_at, chain_attestation, dropped_fields, ...manifestRest } = serialized.manifest; // timestamps are ours; dropped_fields holds field NAMES only (e.g. customer_phone), never values
    assert.ok(Object.keys(dropped_fields).every((k) => /^[a-z_()]+$/.test(k)));
    assert.equal(export_id, EXPORT_A);
    assert.doesNotThrow(() => assertNoPersonalData({ manifest: manifestRest, rows: serialized.rows }));
  });
});

describe("STATIC wiring checks", () => {
  const fn = read("../../results-plan-auditor-export/index.ts");
  const sql = read("../../../migrations/20290312000000_proof_export_audit.sql");
  test("STATIC: edge function is owner-only, scoped by owner id, fails closed without the secret, never returns the secret", () => {
    assert.match(fn, /get_account_owner_id/); assert.match(fn, /ownerId !== u\.user\.id/);
    assert.match(fn, /\.eq\("user_id", ownerId\)/); assert.match(fn, /PROOF_EXPORT_PSEUDONYM_SECRET/);
    assert.match(fn, /no-store/); assert.ok(!/console\.(log|error)\([^)]*secret/i.test(fn));
  });
  test("STATIC: audit row is written before rows are read, and a broken chain blocks the export", () => {
    assert.ok(fn.indexOf('"started"') < fn.indexOf('.from("proof_ledger")'));
    assert.match(fn, /proof_ledger_verify/); assert.match(fn, /CHAIN_INTEGRITY/);
  });
  test("STATIC: migration is idempotent, RLS on, no write grants to clients, service role only", () => {
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.proof_export_audit/); assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /REVOKE (INSERT, UPDATE, DELETE|ALL)[^;]*FROM[^;]*authenticated/); assert.match(sql, /DROP POLICY IF EXISTS/);
    assert.ok(!/CREATE POLICY[^;]*FOR (INSERT|UPDATE|DELETE)/.test(sql));
  });
});
