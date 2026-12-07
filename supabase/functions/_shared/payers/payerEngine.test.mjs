// supabase/functions/_shared/payers/payerEngine.test.mjs
//
// EXECUTES: payerEngine.ts (money, CSV, mapping, row building, status rules).
// STATIC only (no Postgres here): the SQL migration. Those tests are named "STATIC".
// The SQL functions still need the manual checklist in docs/payer-claims/README.md.
//
// Run:  npm run test:scripts:payer-claims

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import {
  MAX_IMPORT_ROWS, buildImportRows, claimProblem, formatCents, normalizeAuthNumber, parseCsv,
  parseMoneyToCents, statusFromText, suggestMapping,
} from "./payerEngine.ts";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(resolve(here, rel), "utf8");

describe("parseMoneyToCents", () => {
  test("valid US amounts", () => {
    assert.equal(parseMoneyToCents("1234"), 123400);
    assert.equal(parseMoneyToCents("$1,234.50"), 123450);
    assert.equal(parseMoneyToCents("0.5"), 50);
    assert.equal(parseMoneyToCents("19.99"), 1999);
    assert.equal(parseMoneyToCents("  75.00 "), 7500);
  });
  test("no float drift", () => assert.equal(parseMoneyToCents("1.15"), 115));
  test("blank is null; malformed is undefined", () => {
    assert.equal(parseMoneyToCents(""), null);
    assert.equal(parseMoneyToCents("   "), null);
    for (const bad of ["abc", "1.234", "1,23", "(25.00)", "-5", "1e3", "12,34.5", "$$5"]) {
      assert.equal(parseMoneyToCents(bad), undefined, bad);
    }
  });
  test("rejects absurd amounts", () => assert.equal(parseMoneyToCents("99999999999999"), undefined));
  test("formatCents", () => {
    assert.equal(formatCents(123450), "$1,234.50");
    assert.equal(formatCents(null), "—");
  });
});

describe("claimProblem / normalizeAuthNumber / statusFromText", () => {
  test("status prerequisites mirror the table CHECKs", () => {
    assert.ok(claimProblem({ status: "authorized", authorizationNumber: null, approvedAmountCents: null }));
    assert.ok(claimProblem({ status: "paid", authorizationNumber: "A1", approvedAmountCents: null }));
    assert.equal(claimProblem({ status: "paid", authorizationNumber: "A1", approvedAmountCents: 0 }), null);
    assert.equal(claimProblem({ status: "pending", authorizationNumber: null, approvedAmountCents: null }), null);
    assert.equal(claimProblem({ status: "denied", authorizationNumber: null, approvedAmountCents: null }), null);
  });
  test("normalizeAuthNumber trims, collapses and bounds", () => {
    assert.equal(normalizeAuthNumber("  AB \t 12\n"), "AB 12");
    assert.equal(normalizeAuthNumber(""), null);
    assert.equal(normalizeAuthNumber("x".repeat(61)), null);
  });
  test("statusFromText accepts keys and labels, reports unknown text", () => {
    assert.equal(statusFromText("PAID"), "paid");
    assert.equal(statusFromText("Pending authorization"), "pending");
    assert.equal(statusFromText(""), null);
    assert.equal(statusFromText("approved by payer"), undefined);
  });
});

describe("parseCsv", () => {
  test("handles BOM, CRLF, quotes, doubled quotes and embedded newlines", () => {
    const p = parseCsv('\uFEFFAuth,Amount,Notes\r\nA1,"1,200.00","said ""ok""\nnext line"\r\nA2,5,\r\n');
    assert.equal(p.error, null);
    assert.deepEqual(p.headers, ["Auth", "Amount", "Notes"]);
    assert.deepEqual(p.rows[0], ["A1", "1,200.00", 'said "ok"\nnext line']);
    assert.deepEqual(p.rows[1], ["A2", "5", ""]);
  });
  test("skips blank lines; reports empty, unclosed quote, duplicate headers, too many rows", () => {
    assert.equal(parseCsv("a,b\n\n1,2\n").rows.length, 1);
    assert.ok(parseCsv("").error);
    assert.ok(parseCsv('a,b\n"1,2\n').error);
    assert.ok(parseCsv("a,A\n1,2").error);
    const big = "a\n" + Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => String(i)).join("\n");
    assert.match(parseCsv(big).error, /Too many rows/);
  });
});

describe("suggestMapping + buildImportRows", () => {
  const csv = parseCsv(
    "Authorization Number,Approved Amount,Status,Notes,Job ID\n" +
      "A100,$250.00,authorized,first,\n" +
      "A101,abc,authorized,,\n" +
      "A100,10,paid,,\n" +
      ",10,paid,,\n" +
      "A102,75.5,maybe,,\n" +
      "A103,20,paid,ok,11111111-2222-3333-4444-555555555555\n" +
      "A104,1,pending,,not-a-uuid\n",
  );

  test("suggests generic headers only", () => {
    const m = suggestMapping(csv.headers);
    assert.equal(m.authorization_number, "Authorization Number");
    assert.equal(m.approved_amount, "Approved Amount");
    assert.equal(m.job_id, "Job ID");
    assert.equal(suggestMapping(["Foo", "Bar"]).authorization_number, "");
  });

  test("builds valid rows and rejects bad ones with reasons", () => {
    const { rows, rejected, mappingError } = buildImportRows(csv, suggestMapping(csv.headers));
    assert.equal(mappingError, null);
    assert.deepEqual(rows.map((r) => r.authorization_number), ["A100", "A103"]);
    assert.equal(rows[0].approved_amount_cents, 25000);
    assert.equal(rows[0].claim_status, "authorized");
    assert.equal(rows[1].job_id, "11111111-2222-3333-4444-555555555555");
    const byRow = Object.fromEntries(rejected.map((r) => [r.row, r.reason]));
    assert.equal(byRow[3], "invalid_amount");
    assert.equal(byRow[4], "duplicate_authorization_in_file");
    assert.equal(byRow[5], "missing_or_invalid_authorization_number");
    assert.equal(byRow[6], "invalid_status");
    assert.equal(byRow[8], "invalid_job_id");
  });

  test("requires the authorization column to be mapped", () => {
    const m = { ...suggestMapping(csv.headers), authorization_number: "" };
    assert.ok(buildImportRows(csv, m).mappingError);
    const missing = { ...suggestMapping(csv.headers), authorization_number: "Nope" };
    assert.ok(buildImportRows(csv, missing).mappingError);
  });

  test("optional columns can stay unmapped", () => {
    const p = parseCsv("Ref\nZ1\nZ2");
    const { rows } = buildImportRows(p, { authorization_number: "Ref", approved_amount: "", claim_status: "", notes: "", job_id: "" });
    assert.equal(rows.length, 2);
    assert.equal(rows[0].approved_amount_cents, null);
    assert.equal(rows[0].claim_status, null);
  });
});

describe("STATIC: migration 20290312000102_job_payer_claims.sql", () => {
  const sql = read("../../../migrations/20290312000102_job_payer_claims.sql");

  test("RLS on, SELECT-only policies gated by the billing helper, no direct write policies", () => {
    assert.match(sql, /payers ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /job_payer_claims ENABLE ROW LEVEL SECURITY/);
    assert.equal((sql.match(/CREATE POLICY/g) ?? []).length, 2);
    assert.equal((sql.match(/DROP POLICY IF EXISTS/g) ?? []).length, 2);
    assert.equal(/CREATE POLICY[^;]*FOR (INSERT|UPDATE|DELETE|ALL)/i.test(sql), false);
    assert.equal((sql.match(/can_manage_payer_claims\(\)\)/g) ?? []).length >= 2, true);
  });

  test("idempotent DDL; jobs column is additive with a default", () => {
    assert.equal(/CREATE TABLE (?!IF NOT EXISTS)/.test(sql), false);
    assert.equal(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/.test(sql), false);
    assert.match(sql, /ADD COLUMN IF NOT EXISTS payer_type text NOT NULL DEFAULT 'customer'/);
    assert.match(sql, /DROP TRIGGER IF EXISTS trg_sync_job_payer_type/);
  });

  test("every SECURITY DEFINER function pins search_path; RPCs revoke PUBLIC and grant authenticated", () => {
    const blocks = sql.split("CREATE OR REPLACE FUNCTION").slice(1);
    assert.ok(blocks.length >= 6);
    for (const b of blocks) {
      const head = b.split("$$")[0];
      if (/SECURITY DEFINER/.test(head)) assert.match(head, /SET search_path = public/);
    }
    for (const fn of ["save_payer", "upsert_job_payer_claim", "remove_job_payer_claim", "import_job_payer_claims"]) {
      assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\(`));
      assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\(`));
    }
  });

  test("the account is never a caller argument and every RPC checks the billing gate", () => {
    assert.equal(/p_user_id|p_owner/.test(sql), false);
    assert.ok((sql.match(/IF NOT public\.can_manage_payer_claims\(\)/g) ?? []).length >= 4);
  });

  test("table CHECKs encode the status prerequisites and amount bounds", () => {
    assert.match(sql, /job_payer_claims_authorized_needs_number/);
    assert.match(sql, /job_payer_claims_paid_needs_amount/);
    assert.match(sql, /approved_amount_cents BETWEEN 0 AND 100000000000/);
    assert.match(sql, /uq_job_payer_claims_auth/);
  });

  test("import matches ONLY on exact (payer, authorization number); creating needs a job id; dry run writes nothing", () => {
    assert.match(sql, /payer_id = p_payer_id AND authorization_number = v_auth/);
    assert.match(sql, /no_matching_claim_and_no_job_id/);
    assert.match(sql, /job_already_has_a_claim/);
    assert.equal((sql.match(/IF NOT p_dry_run THEN/g) ?? []).length, 2);
    assert.match(sql, /jsonb_array_length\(p_rows\) > 500/);
  });
});
