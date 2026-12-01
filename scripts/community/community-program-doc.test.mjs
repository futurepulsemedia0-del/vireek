// Guards docs/community/community-program.md: required sections, no invented commitments, cited paths exist,
// and the migration keeps the security properties the doc relies on.
// Run: node --test scripts/community/community-program-doc.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const doc = readFileSync(resolve(root, "docs/community/community-program.md"), "utf8");
const sql = readFileSync(resolve(root, "supabase/migrations/20290313000000_community_moderation.sql"), "utf8");

test("doc has roles, rules, escalation, metrics, rollback and open decisions", () => {
  for (const h of ["## 2. Roles", "## 3. Rules", "## 5. Escalation", "## 6. Metrics", "## 8. Rollback", "## 9. Open decisions"]) assert.ok(doc.includes(h), `missing ${h}`);
  assert.match(doc, /Moderator/);
  assert.match(doc, /Community manager/);
});

test("doc marks business and legal unknowns and labels targets as PROPOSED", () => {
  assert.match(doc, /TODO\(owner\)/);
  assert.match(doc, /TODO\(counsel\)/);
  assert.match(doc, /PROPOSED/);
  assert.doesNotMatch(doc, /\bguarantee[sd]?\b/i);
});

test("every repo path cited in the doc exists", () => {
  const paths = [...doc.matchAll(/`((?:src|supabase|scripts|docs)\/[A-Za-z0-9_./-]+\.(?:ts|tsx|sql|mjs|md))`/g)].map((m) => m[1]);
  assert.ok(paths.length >= 6);
  for (const p of paths) assert.ok(existsSync(resolve(root, p)), `cited path missing: ${p}`);
});

test("migration: RLS on, no direct write policies, staff gate on every staff RPC, SECURITY DEFINER pinned", () => {
  assert.match(sql, /alter table public\.community_reports enable row level security/);
  assert.match(sql, /alter table public\.community_moderation_actions enable row level security/);
  assert.doesNotMatch(sql, /create policy[^;]*\bfor (insert|update|delete)\b[^;]*community_(reports|moderation_actions)/is);
  for (const fn of ["community_moderation_queue", "set_community_content_hidden", "resolve_community_report", "community_moderation_metrics"]) {
    const body = sql.slice(sql.indexOf(`function public.${fn}(`));
    const upto = body.indexOf("$$;", body.indexOf("$$;") + 3);
    assert.match(body.slice(0, upto), /is_vireek_staff\(/, `${fn} lacks the staff gate`);
  }
  const defs = sql.match(/create or replace function public\.\w+/g) ?? [];
  const definers = sql.match(/security definer\s+set search_path = public/g) ?? [];
  assert.ok(definers.length >= defs.filter((d) => !d.endsWith("immutable")).length, "every function except the trigger must pin search_path");
  assert.match(sql, /revoke all on function public\.report_community_content/);
  assert.match(sql, /append-only/);
});

test("migration is idempotent-shaped (no bare create table/index/policy)", () => {
  for (const m of sql.matchAll(/create table (?!if not exists)/g)) assert.fail(`bare create table at ${m.index}`);
  for (const m of sql.matchAll(/create (unique )?index (?!if not exists)/g)) assert.fail(`bare create index at ${m.index}`);
  const policies = [...sql.matchAll(/create policy "([^"]+)"/g)].map((m) => m[1]);
  for (const p of policies) assert.ok(sql.includes(`drop policy if exists "${p}"`), `policy not dropped first: ${p}`);
});
