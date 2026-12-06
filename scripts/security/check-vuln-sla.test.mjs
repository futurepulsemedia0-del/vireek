import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { checkCraTable, checkSecurityMd, checkPublicCopy, expectedFromConfig } from './check-vuln-sla.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => readFileSync(path.join(ROOT, f), 'utf8');
const cfg = JSON.parse(read('docs/security/vulnerability-sla.json'));
const L = (text, file = 'src/pages/X.tsx') => [{ file, n: 1, text }];

test('real repo: CRA table and SECURITY.md match the config', () => {
  assert.deepEqual(checkCraTable(read('docs/compliance/cra-vulnerability-handling.md'), cfg), []);
  assert.deepEqual(checkSecurityMd(read('SECURITY.md'), cfg), []);
});
test('expected numbers are derived from config', () => {
  assert.deepEqual(expectedFromConfig(cfg).high, [['hours', 24], ['days', 7], ['days', 14]]);
});
test('CRA table drift is caught', () => {
  const md = read('docs/compliance/cra-vulnerability-handling.md').replace('fix target 14 days', 'fix target 21 days');
  assert.ok(checkCraTable(md, cfg).some((p) => p.includes('"high"')));
});
test('SECURITY.md drift is caught', () => {
  const md = read('SECURITY.md').replace('within 3 business days', 'within 2 business days');
  assert.ok(checkSecurityMd(md, cfg).some((p) => p.includes('acknowledge')));
});
test('unpublished: any remediation number in public copy fails', () => {
  assert.equal(checkPublicCopy(L('We patch critical vulnerabilities within 48 hours.'), cfg).length, 1);
  assert.equal(checkPublicCopy(L('Critical vulnerabilities are fixed in 7 days.'), cfg).length, 1);
});
test('reporter-contact numbers from SECURITY.md are always allowed; others are not', () => {
  assert.equal(checkPublicCopy(L('We aim to acknowledge new reports within 3 business days'), cfg).length, 0);
  assert.equal(checkPublicCopy(L('We aim to acknowledge new reports within 2 business days'), cfg).length, 1);
  assert.equal(checkPublicCopy(L('initial severity assessment within 7 business days'), cfg).length, 0);
});
test('published=true allows only configured remediation numbers', () => {
  const pub = { ...cfg, published: true };
  assert.equal(checkPublicCopy(L('High-severity vulnerabilities: fix within 14 days.'), pub).length, 0);
  assert.equal(checkPublicCopy(L('High-severity vulnerabilities: fix within 10 days.'), pub).length, 1);
});
test('sla-check-allow marker and unrelated text are ignored', () => {
  assert.equal(checkPublicCopy(L('Report within 72 hours // sla-check-allow: CRA regulatory deadline vulnerability'), cfg).length, 0);
  assert.equal(checkPublicCopy(L('Expires within 90 days — start the renewal early.'), cfg).length, 0);
});
