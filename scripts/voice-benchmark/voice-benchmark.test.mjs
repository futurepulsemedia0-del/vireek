// Static regression guard for item 125 (public voice benchmark). Plain Node, no database, no browser.
//   node --experimental-strip-types --no-warnings --test scripts/voice-benchmark/voice-benchmark.test.mjs
// It does NOT execute SQL; behavioural DB proof is supabase/tests/database/voice_benchmark_runs.test.sql (run: supabase test db).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const mig = read('supabase/migrations/20290312000000_voice_benchmark_runs.sql');
const page = read('src/pages/VoiceBenchmarksPage.tsx');
const lib = read('src/lib/voiceBenchmark.ts');

test('migration: balanced $$, idempotent creates, no destructive statements', () => {
  assert.equal((mig.match(/\$\$/g) ?? []).length % 2, 0);
  for (const m of mig.matchAll(/^CREATE TABLE (?!IF NOT EXISTS)/gm)) assert.fail(`non-idempotent CREATE TABLE at ${m.index}`);
  assert.ok(!/^\s*(DROP TABLE|DELETE FROM|TRUNCATE)\b/im.test(mig.replace(/\/\*[\s\S]*?\*\//, '')), 'no destructive DDL outside the rollback comment');
  for (const m of mig.matchAll(/^CREATE POLICY "([^"]+)"/gm)) assert.ok(mig.includes(`DROP POLICY IF EXISTS "${m[1]}"`), `policy ${m[1]} not idempotent`);
});

test('migration: RLS on, clients cannot write, anon cannot read the table', () => {
  assert.ok(mig.includes('ALTER TABLE public.voice_benchmark_runs ENABLE ROW LEVEL SECURITY'));
  assert.ok(/REVOKE ALL ON public\.voice_benchmark_runs FROM PUBLIC, anon, authenticated/.test(mig));
  assert.ok(!/GRANT[^;]*(INSERT|UPDATE|DELETE)[^;]*TO[^;]*(anon|authenticated)/i.test(mig));
  assert.ok(/FOR SELECT TO authenticated USING \(public\.is_vireek_staff\(auth\.uid\(\)\)\)/.test(mig));
});

test('migration: only the public read RPC is granted to anon; admin RPCs re-check staff', () => {
  const anonGrants = [...mig.matchAll(/GRANT EXECUTE ON FUNCTION (public\.\w+)\([^)]*\) TO ([^;]+);/g)].filter((m) => /\banon\b/.test(m[2])).map((m) => m[1]);
  assert.deepEqual(anonGrants, ['public.voice_benchmark_public_runs']);
  for (const fn of ['record_run', 'publish_run', 'retract_run']) {
    const body = mig.slice(mig.indexOf(`FUNCTION public.voice_benchmark_${fn}(`));
    assert.ok(body.slice(0, body.indexOf('$$;', 20)).includes('voice_benchmark_assert_admin()'), `${fn} must call the admin check`);
  }
});

test('migration: synthetic datasets and empty runs cannot be published; published rows are immutable', () => {
  assert.ok(mig.includes("CHECK (status = 'draft' OR dataset_kind = 'labeled')"));
  assert.ok(mig.includes('NOT_PUBLISHABLE: only runs on a labeled dataset'));
  assert.ok(mig.includes('NOT_PUBLISHABLE: nothing was measured'));
  assert.ok(mig.includes('VBR_IMMUTABLE'));
  assert.ok(mig.includes('public.voice_benchmark_metrics_ok(metrics)'));
});

test('public RPC exposes no creator id and no metrics for retracted runs', () => {
  const fn = mig.slice(mig.indexOf('FUNCTION public.voice_benchmark_public_runs'));
  assert.ok(!fn.includes('created_by'));
  const retracted = fn.slice(fn.indexOf('ELSE'), fn.indexOf('END AS row_json'));
  assert.ok(!retracted.includes("'metrics'"));
});

test('page and lib contain no hard-coded result numbers', () => {
  for (const [name, src] of [['page', page], ['lib', lib]]) {
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/\b\d+(\.\d+)?\s?%/.test(code.replace(/95% CI/g, '')), `${name}: literal percentage`);
    assert.ok(!/\b\d+\s?ms\b/.test(code), `${name}: literal latency`);
  }
  assert.ok(page.includes('No measured runs have been published yet'));
});

test('route is wired everywhere the existing public benchmark page is', () => {
  assert.ok(read('src/App.tsx').includes('path="/benchmarks/voice"'));
  assert.ok(read('scripts/seo/routes.mjs').includes("'/benchmarks/voice'"));
  assert.ok(read('src/lib/brand/endorsement.ts').includes("'/benchmarks/voice'"));
  assert.ok(read('src/components/Footer.tsx').includes("href: '/benchmarks/voice'"));
  assert.ok(read('docs/ROUTES.md').includes('`/benchmarks/voice`'));
});

test('docs template exists and leaves owner decisions open', () => {
  const doc = read('docs/benchmarks/voice-benchmark.md');
  assert.ok(doc.includes('TODO(owner)'));
});
