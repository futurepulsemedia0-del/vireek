import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkOwners } from './check-owners.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'check-owners.mjs');
const table = (owner, backup) => `# T\n\n| Area | Role | Owner | Backup | Approves changes to |\n|---|---|---|---|---|\n| A | Brand owner | ${owner} | ${backup} | x |\n| B | Engineering owner | Bo | Cy | y |\n`;

test('passes when every owner and backup is named and distinct', () => {
  assert.deepEqual(checkOwners(table('Al', 'Di')).problems, []);
});
test('flags the placeholder in owner and backup', () => {
  const { problems } = checkOwners(table('_assign_', '_assign_'));
  assert.ok(problems.some((p) => p.includes('placeholder')));
  assert.ok(problems.length >= 2);
});
test('flags empty or identical backup', () => {
  assert.ok(checkOwners(table('Al', '')).problems.some((p) => p.includes('backup is empty')));
  assert.ok(checkOwners(table('Al', 'al')).problems.some((p) => p.includes('different person')));
});
test('flags a table with no Backup column', () => {
  const md = '| Role | Owner |\n|---|---|\n| Brand owner | Al |\n';
  assert.ok(checkOwners(md).problems.some((p) => p.includes('Backup')));
});
test('flags a row with the wrong number of cells', () => {
  const md = table('Al', 'Di') + '| C | Odd owner | Al | x |\n';
  assert.ok(checkOwners(md).problems.some((p) => p.includes('cells')));
});
test('placeholder outside the table also counts', () => {
  assert.ok(checkOwners(table('Al', 'Di') + '\nowner: _assign_\n').problems.length > 0);
});
function run(md, enforced) {
  const f = path.join(mkdtempSync(path.join(tmpdir(), 'own-')), 'g.md');
  writeFileSync(f, md);
  const env = { ...process.env }; delete env.BRAND_OWNERS_ENFORCED;
  if (enforced !== undefined) env.BRAND_OWNERS_ENFORCED = enforced;
  return spawnSync(process.execPath, [SCRIPT, f], { env, encoding: 'utf8' });
}
test('exit code: report-only by default, fails when BRAND_OWNERS_ENFORCED=true', () => {
  assert.equal(run(table('_assign_', '_assign_')).status, 0);
  assert.equal(run(table('_assign_', '_assign_'), 'false').status, 0);
  assert.equal(run(table('_assign_', '_assign_'), 'true').status, 1);
  assert.equal(run(table('Al', 'Di'), 'true').status, 0);
});
test('real BRAND_GOVERNANCE.md has the Backup column and passes structure checks', () => {
  const md = readFileSync(path.join(HERE, '..', '..', 'BRAND_GOVERNANCE.md'), 'utf8');
  assert.ok(!checkOwners(md).problems.some((p) => /Backup|not found|cells/.test(p)));
});
