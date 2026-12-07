// Static enforcement guard for the training-data pledge (item 126). Plain Node, no database.
//   node --experimental-strip-types --no-warnings --test scripts/compliance/model-improvement-pledge.test.mjs
// It does NOT execute SQL. Behavioural proof lives in supabase/tests/database/model_improvement_pledge.test.sql (supabase test db).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const MIG_DIR = path.join(root, 'supabase', 'migrations');
const NEW_MIG = '20290312000100_model_improvement_pledge.sql';
const migFiles = fs.readdirSync(MIG_DIR).filter((f) => /^\d{14}_.+\.sql$/.test(f)).sort();
const newSql = read(`supabase/migrations/${NEW_MIG}`);

const { PIPELINES, CONSENT_PLUMBING } = await import('../../src/lib/dataPromise/registry.ts');
const { isModelImprovementAllowed, filterModelImprovementAllowed } = await import('../../supabase/functions/_shared/model-improvement/guard.ts');

// ---- helpers: latest CREATE of a function / view across the ordered migrations ---------------------------------
const CREATE_RE = /^CREATE\s+(?:OR\s+REPLACE\s+)?(FUNCTION|VIEW)\s+(?:public\.)?(\w+)/gim;
const STMT_START = /^CREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|VIEW|TABLE|TRIGGER|POLICY|INDEX|UNIQUE|EXTENSION)\b/im;
const latest = new Map(); // `${KIND}:${name}` -> { file, body }
for (const f of migFiles) {
  const s = fs.readFileSync(path.join(MIG_DIR, f), 'utf8');
  for (const m of s.matchAll(CREATE_RE)) {
    const rest = s.slice(m.index + m[0].length);
    const next = rest.search(new RegExp(STMT_START.source, 'im'));
    latest.set(`${m[1].toUpperCase()}:${m[2]}`, { file: f, body: m[0] + (next < 0 ? rest : rest.slice(0, next)) });
  }
}
const def = (kind, name) => latest.get(`${kind}:${name}`);

test('migration is idempotent-shaped and safe', () => {
  assert.equal((newSql.match(/\$\$/g) ?? []).length % 2, 0);
  assert.ok(!/^\s*(DROP TABLE|DELETE FROM|TRUNCATE)\b/im.test(newSql.replace(/\/\*[\s\S]*?\*\//, '')));
  for (const m of newSql.matchAll(/^CREATE TABLE (?!IF NOT EXISTS)/gm)) assert.fail(`non-idempotent CREATE TABLE at ${m.index}`);
  for (const m of newSql.matchAll(/^CREATE POLICY "([^"]+)"/gm)) assert.ok(newSql.includes(`DROP POLICY IF EXISTS "${m[1]}"`));
  assert.ok(newSql.includes('ADD COLUMN IF NOT EXISTS requires_model_improvement boolean NOT NULL DEFAULT true'));
});

test('default is OFF and failure mode is closed', () => {
  assert.ok(/allow_model_improvement boolean NOT NULL DEFAULT false/.test(newSql));
  const gate = def('FUNCTION', 'model_improvement_allowed').body;
  assert.ok(gate.includes('p_user IS NOT NULL') && gate.includes('allow_model_improvement IS TRUE'));
});

test('clients can read their own row but never write it; the gate predicate is service-role only', () => {
  assert.ok(!/GRANT[^;]*(INSERT|UPDATE|DELETE)[^;]*TO[^;]*(anon|authenticated)/i.test(newSql));
  assert.ok(/REVOKE ALL ON FUNCTION public\.model_improvement_allowed\(uuid\) FROM PUBLIC, anon, authenticated/.test(newSql));
  assert.ok(/GRANT EXECUTE ON FUNCTION public\.model_improvement_allowed\(uuid\) TO service_role;/.test(newSql));
  const setFn = def('FUNCTION', 'set_allow_model_improvement').body;
  assert.ok(setFn.includes('get_account_owner_id() IS DISTINCT FROM auth.uid()'), 'owner-only check');
  assert.ok(newSql.includes('model_improvement_events_append_only'));
});

test('central gate: latest xtl_contributors carries the pledge predicate', () => {
  const d = def('FUNCTION', 'xtl_contributors');
  assert.equal(d.file, NEW_MIG, 'no later migration may redefine xtl_contributors without the gate');
  assert.ok(d.body.includes('requires_model_improvement') && d.body.includes('model_improvement_allowed(c.user_id)'));
});

test('every flow in the cross_tenant_flows registry is covered by a pledge entry', () => {
  const sql = read('supabase/migrations/20290305000000_cross_tenant_consent_enforcement.sql');
  const flows = [...sql.matchAll(/^\s+\('([a-z0-9_]+)',\s+(?:'[a-z]+'|NULL),/gm)].map((m) => m[1]).sort();
  const covered = PIPELINES.flatMap((p) => p.enforcement).filter((e) => e.kind === 'central_flow_gate').map((e) => e.flow).sort();
  assert.deepEqual(covered, flows);
});

for (const p of PIPELINES) {
  test(`pipeline ${p.key} (${p.scope}) is classified and enforced`, () => {
    assert.ok(p.label && p.reads && p.produces);
    if (p.scope === 'cross_account_learning') {
      assert.ok(p.enforcement.length > 0 && p.enforcement.every((e) => e.kind !== 'none'), 'cross-account learning needs a real guard');
    } else if (p.scope === 'own_account_only') {
      assert.ok(p.enforcement.length === 1 && p.enforcement[0].kind === 'none' && p.enforcement[0].reason.length > 20);
    } else {
      assert.ok(p.enforcement.length === 1 && p.enforcement[0].kind === 'none' && p.enforcement[0].reason.includes('TODO(counsel)'));
    }
    for (const e of p.enforcement) {
      if (e.kind === 'central_flow_gate') {
        const d = def('FUNCTION', e.fn);
        assert.ok(d, `${e.fn} not found`);
        assert.ok(d.body.includes(`xtl_contribut`) && d.body.includes(`'${e.flow}'`), `${e.fn} (latest in ${d.file}) lost the '${e.flow}' gate`);
      } else if (e.kind === 'sql_function' || e.kind === 'sql_view') {
        const d = e.kind === 'sql_function' ? def('FUNCTION', e.fn) : def('VIEW', e.view);
        assert.ok(d, 'object not found');
        assert.ok(d.body.includes('model_improvement_allowed('), `${e.fn ?? e.view} (latest in ${d.file}) lacks the pledge predicate`);
      } else if (e.kind === 'sql_patch') {
        assert.ok(newSql.includes('pg_get_functiondef') && newSql.includes(`proname = '${e.fn}'`) && newSql.includes('model_improvement_allowed(c.user_id)'));
        const original = def('FUNCTION', e.fn);
        assert.ok(original && !original.body.includes('model_improvement_allowed'), 'the patched function must still be the ungated original');
        assert.equal(original.body.split("  FROM sde_consents c\n  WHERE c.status = 'granted';").length - 1, 1, 'patch anchor must occur exactly once');
        assert.ok(!migFiles.some((f) => f > e.migration && fs.readFileSync(path.join(MIG_DIR, f), 'utf8').includes(`FUNCTION public.${e.fn}(`)), `${e.fn} redefined after the patch`);
      } else if (e.kind === 'edge_guard') {
        const src = read(e.file);
        assert.ok(src.includes('_shared/model-improvement/guard.ts'));
        const at = src.indexOf('isModelImprovementAllowed(admin');
        const write = src.indexOf('voice_prior_contributions');
        assert.ok(at > 0 && write > at, 'guard call must precede the cross-account write');
      }
    }
  });
}

test('any function that reads a cross-account consent flag is classified (new pipelines must be decided on)', () => {
  const flags = ['xtl_contribut', 'share_cross_tenant', 'pooled_priors_opt_in', 'sde_consents', 'failure_atlas_consent', 'evidence_sharing_consent', 'report_contribution_settings', 'failure_atlas_participation', 'contribute_to_network', 'share_global', 'failure_genome_contribute'];
  const known = new Set(CONSENT_PLUMBING);
  for (const p of PIPELINES) for (const e of p.enforcement) { if (e.fn) known.add(e.fn); if (e.view) known.add(e.view); if (e.kind === 'central_flow_gate') known.add(e.fn); }
  const unclassified = [];
  for (const [k, v] of latest) {
    const name = k.split(':')[1];
    if (flags.some((f) => v.body.includes(f)) && !known.has(name)) unclassified.push(`${name} (${v.file})`);
  }
  assert.deepEqual(unclassified, [], `Classify in src/lib/dataPromise/registry.ts (PIPELINES or CONSENT_PLUMBING): ${unclassified.join(', ')}`);
});

test('edge functions that write cross-account tables use the guard', () => {
  const tables = ['voice_prior_contributions', 'outcome_cross_tenant_aggregates', 'outcome_aggregate_contributions', 'sde_intelligence_cells'];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const files = walk(path.join(root, 'supabase', 'functions')).filter((f) => /\.ts$/.test(f) && !/\.test\.ts$/.test(f) && !f.includes('model-improvement'));
  const offenders = [];
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8');
    for (const t of tables) {
      if (new RegExp(`from\\(["'\`]${t}["'\`]\\)\\s*\\.(insert|upsert|update)`).test(s) && !s.includes('model-improvement/guard.ts')) offenders.push(`${path.relative(root, f)} -> ${t}`);
    }
  }
  assert.deepEqual(offenders, []);
});

// ---- guard behaviour (fake client) -------------------------------------------------------------------------------
const fake = (result) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => result() }) }) }) });
test('guard: only an explicit true allows; everything else fails closed', async () => {
  assert.equal(await isModelImprovementAllowed(fake(() => ({ data: { allow_model_improvement: true }, error: null })), 'u1'), true);
  assert.equal(await isModelImprovementAllowed(fake(() => ({ data: { allow_model_improvement: false }, error: null })), 'u1'), false);
  assert.equal(await isModelImprovementAllowed(fake(() => ({ data: null, error: null })), 'u1'), false);
  assert.equal(await isModelImprovementAllowed(fake(() => ({ data: { allow_model_improvement: null }, error: null })), 'u1'), false);
  assert.equal(await isModelImprovementAllowed(fake(() => ({ data: { allow_model_improvement: true }, error: { message: 'boom' } })), 'u1'), false);
  assert.equal(await isModelImprovementAllowed(fake(() => { throw new Error('network'); }), 'u1'), false);
  assert.equal(await isModelImprovementAllowed(fake(() => ({ data: { allow_model_improvement: true }, error: null })), ''), false);
  assert.equal(await isModelImprovementAllowed(fake(() => ({ data: { allow_model_improvement: true }, error: null })), null), false);
});

test('guard: filter keeps only allowed accounts', async () => {
  const admin = { from: () => ({ select: () => ({ eq: (_c, id) => ({ maybeSingle: async () => ({ data: { allow_model_improvement: id === 'a' || id === 'c' }, error: null }) }) }) }) };
  assert.deepEqual(await filterModelImprovementAllowed(admin, ['a', 'b', 'c']), ['a', 'c']);
});

// ---- UI / route wiring ---------------------------------------------------------------------------------------------
test('public page and owner card are derived from the register and wired', () => {
  const page = read('src/pages/DataPromisePage.tsx');
  assert.ok(page.includes("from '@/lib/dataPromise/registry'") && page.includes('PIPELINES.filter'));
  assert.ok(page.includes('PLEDGE_STATUS') && page.includes('waiting for legal review'));
  const card = read('src/components/ModelImprovementCard.tsx');
  assert.ok(card.includes("from '@/lib/dataPromise/registry'") && card.includes('disabled={!setting.is_owner}'));
  assert.ok(read('src/pages/DataGovernancePage.tsx').includes('<ModelImprovementCard />'));
  assert.ok(read('src/App.tsx').includes('path="/data-promise"'));
  const lib = read('src/lib/modelImprovement.ts');
  assert.ok(lib.includes("rpc('set_allow_model_improvement'") && lib.includes('allow_model_improvement === true'));
});

test('draft wording is not indexed or linked until counsel approves', async () => {
  const { PLEDGE_STATUS } = await import('../../src/lib/dataPromise/registry.ts');
  const routes = read('scripts/seo/routes.mjs');
  const staticList = routes.slice(routes.indexOf('STATIC_PUBLIC_PATHS = ['), routes.indexOf('FLAG_GATED_PUBLIC_PATHS'));
  if (PLEDGE_STATUS !== 'approved') {
    assert.ok(!staticList.includes("'/data-promise'"), 'draft page must not be in the sitemap list');
    assert.ok(!read('src/components/Footer.tsx').includes('/data-promise'), 'draft page must not be linked from the footer');
  }
  assert.ok(routes.includes("'/data-promise'"), 'route must be classified');
});
