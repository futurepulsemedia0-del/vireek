// Static guards for the speak-up channel and the ICP template. They do NOT execute SQL (that is
// supabase/tests/database/ethics_reports.test.sql, which needs a database). They keep the migration, the edge
// function registration, the policy template and docs/strategy/icp.md in step with the code they describe.
// Run: node --test scripts/compliance/speak-up.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');
const mig = read('supabase/migrations/20290315000000_ethics_reports.sql');
const policy = read('docs/governance/speak-up-policy.md');
const icp = read('docs/strategy/icp.md');

test('every ethics table has RLS enabled, client privileges revoked and no policy', () => {
  const tables = [...mig.matchAll(/CREATE TABLE IF NOT EXISTS public\.(ethics_\w+)/g)].map((m) => m[1]);
  assert.equal(tables.length, 5);
  for (const t of tables) {
    assert.ok(mig.includes(`ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY`), `${t}: RLS`);
    assert.match(mig, new RegExp(`REVOKE ALL ON public\\.${t} FROM PUBLIC, anon, authenticated`), `${t}: revoke`);
  }
  assert.ok(!/CREATE POLICY/i.test(mig), 'no client policies: access is RPC-only');
});

test('every SECURITY DEFINER function pins search_path', () => {
  const defs = mig.split('CREATE OR REPLACE FUNCTION').slice(1).filter((d) => /SECURITY DEFINER/.test(d.split('$$')[0]));
  assert.ok(defs.length >= 10);
  for (const d of defs) assert.match(d.split('$$')[0], /SET search_path = public, pg_temp/, d.slice(0, 60));
});

test('intake and purge RPCs are service_role only; handler RPCs are not granted to anon', () => {
  for (const fn of ['ethics_submit_report', 'ethics_reporter_status', 'ethics_channel_open', 'ethics_handler_emails', 'ethics_purge_report']) {
    assert.match(mig, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) TO service_role;`), fn);
    assert.ok(!new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) TO authenticated`).test(mig), `${fn} must not reach clients`);
  }
  for (const fn of ['ethics_list_reports', 'ethics_get_report', 'ethics_transition_report', 'ethics_message_reporter', 'ethics_recuse_self']) {
    assert.match(mig, new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\([^)]*\\) FROM PUBLIC, anon;`), fn);
    assert.match(mig, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) TO authenticated;`), fn);
    assert.ok(policy.includes(fn), `policy template should name ${fn}`);
  }
});

test('the migration never hard-codes a legal deadline or retention period', () => {
  assert.ok(!/DEFAULT\s+\d+\s*(days|DAYS)/.test(mig));
  assert.match(mig, /ack_days\s+integer CHECK \(ack_days IS NULL/);
});

test('the edge function is registered: config, function policy, public-endpoints doc, and has no wildcard CORS', () => {
  assert.match(read('supabase/config.toml'), /\[functions\.ethics-report\]\s*\nverify_jwt = false/);
  const pol = JSON.parse(read('docs/security/function-policy.json')).declared['ethics-report'];
  assert.equal(pol.auth, 'public');
  assert.ok(pol.justification.length > 40);
  assert.ok(read('docs/security/public-endpoints.md').includes('| ethics-report |'));
  const fn = read('supabase/functions/ethics-report/index.ts');
  assert.ok(!/Access-Control-Allow-Origin["']?\s*[:,]\s*["']\*/.test(fn));
  assert.match(fn, /failClosed: true/);
  assert.ok(!/console\.(log|error)\([^)]*body/.test(fn), 'request bodies must not be logged');
});

test('the route is registered for the app, the sitemap and prerendering', () => {
  assert.match(read('src/App.tsx'), /path="\/speak-up" element=\{<SpeakUpPage \/>\}/);
  assert.ok(read('scripts/seo/routes.mjs').includes("'/speak-up'"));
  assert.ok(read('public/sitemap.xml').includes('https://vireek.com/speak-up'));
});

test('the policy template makes no unreviewed legal promise', () => {
  assert.match(policy, /DRAFT: not approved/);
  assert.ok((policy.match(/TODO\(counsel\)/g) ?? []).length >= 5);
  assert.ok(!/guarantee(s|d)? (anonym|protection)/i.test(policy));
  assert.ok(policy.includes('docs/compliance/ethics-channel.md'));
});

test('icp.md lists every trade and every plan price found in the source files', () => {
  const ind = read('src/lib/industries.ts');
  const slugs = [...ind.matchAll(/^\s{4}slug: '([a-z-]+)'/gm)].map((m) => m[1]);
  assert.equal(slugs.length, 13);
  for (const s of slugs) assert.ok(icp.includes(`\`${s}\``), `icp.md missing trade ${s}`);
  const pr = read('src/lib/pricing.ts');
  const nums = (key) => [...pr.matchAll(new RegExp(`${key}: (\\d+)`, 'g'))].map((m) => Number(m[1]));
  for (const n of [...nums('monthly'), ...nums('annual'), ...nums('startingAt')].filter((n) => n > 0)) {
    assert.ok(icp.includes(n.toLocaleString('en-US')), `icp.md missing price ${n}`);
  }
  assert.ok(icp.includes('$2,500') && pr.includes('Onboarding from $2,500'));
  assert.ok((icp.match(/TODO\(owner\)/g) ?? []).length >= 20);
});
