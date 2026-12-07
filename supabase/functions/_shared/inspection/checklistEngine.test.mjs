// supabase/functions/_shared/inspection/checklistEngine.test.mjs
//
// What this file EXECUTES: the pure TypeScript in checklistEngine.ts and reportEngine.ts.
// What it can only check STATICALLY (no Postgres / Deno here): the SQL migration and the
// edge-function wiring. Those tests are named "STATIC" so a pass is never mistaken for an
// executed database test. The SQL functions themselves still need the manual checklist in
// docs/inspection-checklists/README.md run against a real Supabase project.
//
// Run:  npm run test:scripts:inspection-checklists

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import {
  LIMITS, buildReportFeed, cleanSchemaForSave, evaluateProgress, flattenItems, moveItem,
  photoRequired, slugify, takenIds, validateAnswer, validateSchema,
} from "./checklistEngine.ts";
import { deriveOverallResult } from "./reportEngine.ts";

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(resolve(here, rel), "utf8");

const item = (id, over = {}) => ({ id, label: `Item ${id}`, photo: "never", allow_na: true, ...over });
const schema = () => ({
  sections: [
    { id: "safety", title: "Safety", items: [item("a", { photo: "on_fail", allow_na: false }), item("b")] },
    { id: "findings", title: "Findings", items: [item("c", { photo: "always" })] },
  ],
});

describe("validateSchema", () => {
  test("accepts a well-formed schema", () => assert.equal(validateSchema(schema()), null));

  test("rejects non-objects, missing sections and empty sections", () => {
    assert.ok(validateSchema(null));
    assert.ok(validateSchema({}));
    assert.ok(validateSchema({ sections: [] }));
    assert.ok(validateSchema({ sections: [{ id: "s", title: "S", items: [] }] }));
  });

  test("rejects duplicate item ids across sections", () => {
    const s = schema();
    s.sections[1].items[0].id = "a";
    assert.match(validateSchema(s), /duplicate item id/);
  });

  test("rejects duplicate section ids and bad id characters", () => {
    const s = schema();
    s.sections[1].id = "safety";
    assert.match(validateSchema(s), /duplicate section id/);
    const t = schema();
    t.sections[0].items[0].id = "Bad Id!";
    assert.match(validateSchema(t), /invalid id/);
  });

  test("rejects unknown photo rules and non-boolean allow_na", () => {
    const s = schema();
    s.sections[0].items[0].photo = "sometimes";
    assert.match(validateSchema(s), /photo must be/);
    const t = schema();
    t.sections[0].items[0].allow_na = "yes";
    assert.match(validateSchema(t), /allow_na/);
  });

  test("enforces text and size limits", () => {
    const s = schema();
    s.sections[0].items[0].label = "x".repeat(LIMITS.labelLength + 1);
    assert.match(validateSchema(s), /label/);
    const t = schema();
    t.sections[0].title = "   ";
    assert.match(validateSchema(t), /title/);
    const many = { sections: Array.from({ length: LIMITS.maxSections + 1 }, (_, i) => ({ id: `s${i}`, title: "T", items: [item(`i${i}`)] })) };
    assert.match(validateSchema(many), /sections/);
  });
});

describe("photoRequired", () => {
  test("never / on_fail / always across results", () => {
    assert.equal(photoRequired({ photo: "never" }, "fail"), false);
    assert.equal(photoRequired({ photo: "on_fail" }, "fail"), true);
    assert.equal(photoRequired({ photo: "on_fail" }, "pass"), false);
    assert.equal(photoRequired({ photo: "always" }, "pass"), true);
    assert.equal(photoRequired({ photo: "always" }, "fail"), true);
    assert.equal(photoRequired({ photo: "always" }, "na"), false);
    assert.equal(photoRequired({ photo: "always" }, null), false);
  });
});

describe("evaluateProgress", () => {
  test("empty answers: everything unanswered, not complete", () => {
    const p = evaluateProgress(schema(), {});
    assert.deepEqual(p.unanswered, ["a", "b", "c"]);
    assert.equal(p.complete, false);
    assert.equal(p.percent, 0);
  });

  test("complete only when answered AND required photos present", () => {
    const answers = {
      a: { result: "fail" },
      b: { result: "na" },
      c: { result: "pass", photos: ["u/j/c.jpg"] },
    };
    let p = evaluateProgress(schema(), answers);
    assert.deepEqual(p.missingPhoto, ["a"]); // on_fail + fail + no photo
    assert.equal(p.complete, false);
    answers.a.photos = ["u/j/a.jpg"];
    p = evaluateProgress(schema(), answers);
    assert.equal(p.complete, true);
    assert.equal(p.failed, 1);
    assert.equal(p.na, 1);
    assert.equal(p.passed, 1);
    assert.equal(p.percent, 100);
  });

  test("a pass on an on_fail item never needs a photo; an always item does", () => {
    const p = evaluateProgress(schema(), { a: { result: "pass" }, b: { result: "pass" }, c: { result: "pass" } });
    assert.deepEqual(p.missingPhoto, ["c"]);
  });

  test("ignores answers for unknown items and prototype keys", () => {
    const p = evaluateProgress(schema(), { zzz: { result: "pass" }, constructor: { result: "pass" } });
    assert.equal(p.answered, 0);
  });
});

describe("validateAnswer", () => {
  test("rejects N/A where not allowed, bad result, long note, too many photos", () => {
    const a = schema().sections[0].items[0]; // allow_na false
    assert.match(validateAnswer(a, { result: "na" }), /N\/A/);
    assert.ok(validateAnswer(a, { result: "maybe" }));
    assert.ok(validateAnswer(a, { result: "pass", note: "x".repeat(LIMITS.noteLength + 1) }));
    assert.ok(validateAnswer(a, { result: "pass", photos: new Array(LIMITS.maxPhotosPerItem + 1).fill("a/b") }));
    assert.equal(validateAnswer(a, { result: "fail", note: "ok", photos: ["u/j/a.jpg"] }), null);
  });
});

describe("buildReportFeed (inspection report feed)", () => {
  const row = (answers, over = {}) => ({ id: "r1", template_name: "T", schema: schema(), answers, status: "completed", ...over });

  test("carries result, section and note; unanswered items stay not done", () => {
    const feed = buildReportFeed([row({ a: { result: "fail", note: " leaking ", photos: ["u/j/a.jpg"], answered_at: "2029-01-01T00:00:00Z" } })]);
    assert.equal(feed.items.length, 3);
    const a = feed.items[0];
    assert.equal(a.section, "Safety");
    assert.equal(a.result, "fail");
    assert.equal(a.note, "leaking");
    assert.equal(a.done, true);
    assert.equal(a.completed_at, "2029-01-01T00:00:00Z");
    assert.equal(feed.items[1].done, false);
    assert.equal(feed.items[1].result, null);
  });

  test("only failed or photo-required items contribute photos, with captions", () => {
    const feed = buildReportFeed([
      row({ a: { result: "fail", photos: ["u/j/a.jpg"] }, b: { result: "pass", photos: ["u/j/b.jpg"] }, c: { result: "pass", photos: ["u/j/c.jpg"] } }),
    ]);
    assert.deepEqual(feed.photos.map((p) => p.path), ["u/j/a.jpg", "u/j/c.jpg"]);
    assert.match(feed.photos[0].caption, /Safety — Item a \(Failed\)/);
    assert.match(feed.photos[1].caption, /\(Required\)/);
    assert.ok(feed.photos.every((p) => p.bucket === "job-evidence-photos"));
  });

  test("drops unsafe storage paths and duplicates", () => {
    const feed = buildReportFeed([
      row({ a: { result: "fail", photos: ["../x/a.jpg", "/abs/a.jpg", "https://evil/a.jpg", "u\\a.jpg", "u/j/ok.jpg", "u/j/ok.jpg"] } }),
    ]);
    assert.deepEqual(feed.photos.map((p) => p.path), ["u/j/ok.jpg"]);
  });

  test("skips a malformed snapshot instead of trusting it", () => {
    const feed = buildReportFeed([row({}, { schema: { sections: [] } })]);
    assert.equal(feed.items.length, 0);
  });

  test("caps photos", () => {
    const photos = Array.from({ length: 10 }, (_, i) => `u/j/p${i}.jpg`);
    const feed = buildReportFeed([row({ a: { result: "fail", photos } })], 4);
    assert.equal(feed.photos.length, 4);
  });

  test("a failed item makes the suggested overall result 'fail'; unanswered makes it 'attention'", () => {
    const failed = buildReportFeed([row({ a: { result: "fail" }, b: { result: "pass" }, c: { result: "pass" } })]);
    assert.equal(deriveOverallResult(failed.items, null), "fail");
    const partial = buildReportFeed([row({ b: { result: "pass" } })]);
    assert.equal(deriveOverallResult(partial.items, null), "attention");
    const clean = buildReportFeed([row({ a: { result: "pass" }, b: { result: "na" }, c: { result: "pass" } })]);
    assert.equal(deriveOverallResult(clean.items, null), "pass");
  });

  test("old-style checklist items (no result) keep their previous behaviour", () => {
    assert.equal(deriveOverallResult([{ label: "x", done: true, completed_at: null }], null), "pass");
    assert.equal(deriveOverallResult([{ label: "x", done: false, completed_at: null }], null), "attention");
    assert.equal(deriveOverallResult([], null), null);
  });
});

describe("builder helpers", () => {
  test("slugify avoids collisions and produces valid ids", () => {
    const taken = new Set(["item"]);
    const id = slugify("item", taken, "item");
    assert.notEqual(id, "item");
    assert.match(id, /^[a-z0-9_]{1,40}$/);
    assert.match(slugify("  Ünïcode / Label!! ", new Set(), "x"), /^[a-z0-9_]{1,40}$/);
  });

  test("takenIds covers sections and items; flattenItems keeps order", () => {
    const s = schema();
    assert.deepEqual([...takenIds(s)].sort(), ["a", "b", "c", "findings", "safety"]);
    assert.deepEqual(flattenItems(s).map((i) => i.id), ["a", "b", "c"]);
  });

  test("cleanSchemaForSave trims labels and drops blank items and empty sections", () => {
    const cleaned = cleanSchemaForSave({
      sections: [
        { id: "s1", title: " Safety ", items: [item("a", { label: "  Real  " }), item("b", { label: "   " })] },
        { id: "s2", title: "Empty", items: [item("c", { label: "" })] },
      ],
    });
    assert.equal(cleaned.sections.length, 1);
    assert.equal(cleaned.sections[0].title, "Safety");
    assert.deepEqual(cleaned.sections[0].items.map((i) => i.label), ["Real"]);
    assert.equal(validateSchema(cleaned), null);
  });

  test("moveItem is pure and bounded", () => {
    const list = [1, 2, 3];
    assert.deepEqual(moveItem(list, 0, 1), [2, 1, 3]);
    assert.deepEqual(moveItem(list, 0, -1), [1, 2, 3]);
    assert.deepEqual(list, [1, 2, 3]);
  });
});

describe("STATIC: migration 20290312000101_inspection_checklists.sql", () => {
  const sql = read("../../../migrations/20290312000101_inspection_checklists.sql");

  test("both tables enable RLS and expose SELECT only (no direct write policies)", () => {
    assert.match(sql, /inspection_checklist_templates ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /job_inspection_checklists ENABLE ROW LEVEL SECURITY/);
    assert.equal(/CREATE POLICY[^;]*FOR (INSERT|UPDATE|DELETE|ALL)/i.test(sql), false);
    assert.equal((sql.match(/CREATE POLICY/g) ?? []).length, 2);
  });

  test("every policy is preceded by DROP POLICY IF EXISTS and every object is idempotent", () => {
    assert.equal((sql.match(/DROP POLICY IF EXISTS/g) ?? []).length, 2);
    assert.equal(/CREATE TABLE (?!IF NOT EXISTS)/.test(sql), false);
    assert.equal(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/.test(sql), false);
  });

  test("every SECURITY DEFINER function pins search_path and is revoked from PUBLIC", () => {
    const fns = sql.match(/CREATE OR REPLACE FUNCTION public\.(\w+)/g) ?? [];
    const definers = sql.split("CREATE OR REPLACE FUNCTION").slice(1).filter((b) => /SECURITY DEFINER/.test(b.split("$$")[0]));
    assert.ok(definers.length >= 6);
    for (const block of definers) assert.match(block.split("$$")[0], /SET search_path = public/);
    for (const name of ["save_inspection_checklist_template", "delete_inspection_checklist_template", "attach_job_inspection_checklist", "save_job_inspection_answers", "complete_job_inspection_checklist", "reopen_job_inspection_checklist"]) {
      assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${name}\\(`));
      assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${name}\\(`));
    }
    assert.ok(fns.length >= 7);
  });

  test("template management is gated by can_manage_field_forms(); account is derived from auth", () => {
    assert.ok((sql.match(/can_manage_field_forms\(\)/g) ?? []).length >= 3);
    assert.match(sql, /get_account_owner_id\(\)/);
    assert.equal(/p_user_id|p_owner/.test(sql), false); // callers can never choose the account
  });

  test("answers cannot reference another user's storage folder", () => {
    assert.match(sql, /not in your upload folder/);
    assert.match(sql, /v_photo LIKE '%\.\.%'/);
  });

  test("completion enforces answered items and photo rules", () => {
    assert.match(sql, /'always'/);
    assert.match(sql, /'on_fail'/);
    assert.match(sql, /incomplete:/);
  });
});

describe("STATIC: wiring", () => {
  test("inspection-reports create action reads the job's checklists via the shared engine", () => {
    const fn = read("../../inspection-reports/index.ts");
    assert.match(fn, /buildReportFeed/);
    assert.match(fn, /job_inspection_checklists/);
    assert.match(fn, /\.eq\("user_id", accountOwnerId\)/);
  });
});
