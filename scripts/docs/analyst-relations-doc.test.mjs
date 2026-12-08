// node --test scripts/docs/analyst-relations-doc.test.mjs
// Keeps docs/marketing/analyst-relations.md honest: paths and routes exist, claim ids and statuses match claims.ts,
// and no analyst firm is named (names must come from primary sources, never from this file).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const DOC = read('docs/marketing/analyst-relations.md');
const CLAIMS = read('src/lib/trust/claims.ts');
const APP = read('src/App.tsx');

const block = (name) => {
  const m = new RegExp(`<!-- ${name}:start -->([\\s\\S]*?)<!-- ${name}:end -->`).exec(DOC);
  assert.ok(m, `marker "${name}" missing`);
  return m[1];
};
const rows = (b) =>
  b.split('\n').filter((l) => l.startsWith('|')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()))
    .filter((c) => !c.every((x) => /^-+$/.test(x))).slice(1);
const ticks = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

const claimStatus = (id) =>
  new RegExp(`id: '${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}',[\\s\\S]*?status: '([a-z_]+)'`).exec(CLAIMS)?.[1];

test('claim ids and statuses in 3a and 3b match claims.ts', () => {
  const all = [...rows(block('claims')), ...rows(block('statuses'))];
  assert.ok(all.length >= 11);
  for (const [idCell, status] of all) {
    const id = idCell.replace(/`/g, '');
    assert.equal(claimStatus(id), status, `${id}: doc says ${status}, claims.ts says ${claimStatus(id)}`);
  }
});

test('exactly one claim is verified in claims.ts, and it is the one the doc lists in 3a', () => {
  const verified = [...CLAIMS.matchAll(/status: 'verified'/g)].length;
  assert.equal(verified, 1);
  assert.equal(rows(block('claims')).length, 1);
});

test('the entry count stated in 3d is the real one', () => {
  const n = [...CLAIMS.matchAll(/^\s{4}id: '/gm)].length;
  assert.equal(n, 15, `claims.ts now has ${n} entries; update section 3d and the "fifteen" wording`);
});

test('every repo path and public route named in the doc exists', () => {
  const paths = ticks(DOC).filter((t) => /^(docs|src|eval|scripts|supabase)\/[\w.\-/]+$/.test(t));
  assert.ok(paths.length >= 15);
  const missing = paths.filter((p) => !existsSync(path.join(ROOT, p)));
  assert.deepEqual(missing, []);
  const routes = ticks(block('artifacts')).filter((t) => t.startsWith('/'))
    .flatMap((t) => t.split(',').map((x) => x.trim()));
  assert.ok(routes.length >= 5);
  for (const r of routes) assert.ok(APP.includes(`path="${r}"`), `route ${r} not registered in src/App.tsx`);
});

test('every cross-referenced document exists', () => {
  for (const f of ['docs/brand/analyst-plan.md', 'docs/brand/category-narrative.md', 'docs/proof/roi-method.md']) {
    assert.ok(existsSync(path.join(ROOT, f)), f);
  }
});

test('no analyst firm is named and open cells are marked TODO', () => {
  const firms = /\b(gartner|forrester|idc|g2|capterra|software advice|getapp|omdia|ovum|everest group|constellation research|hfs|gigaom|451 research|sapphire)\b/i;
  assert.doesNotMatch(DOC, firms);
  assert.match(DOC, /TODO\(owner\)/);
  assert.match(DOC, /TODO\(counsel\)/);
});
