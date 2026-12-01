// node --test scripts/compliance/tia-tracker.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyBlock, BEGIN, END, parseSubprocessors, renderTable, validateTracker } from './tia-tracker.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const procs = [
  { name: 'Vapi Inc.', location: 'United States' },
  { name: 'Acme | Co', location: '[VERIFY]' },
];
const yes = () => true;
const base = { processor: 'Vapi Inc.', status: 'drafted_pending_counsel', tia: 'x.md', conclusion: 'TODO(counsel)' };
const approved = { processor: 'Vapi Inc.', status: 'approved', tia: 'x.md', mechanism: 'SCC Module 3', reviewer: 'A. Counsel', reviewDate: '2027-01-10', nextReview: '2028-01-10', counselRef: 'MEMO-1', conclusion: 'proceed_with_measures' };
const check = (entries) => validateTracker({ schema: 1, entries }, procs, yes);

test('parseSubprocessors reads every row and fails loudly on an unparseable one', () => {
  const ok = "  { name: 'A, Inc.', purpose: 'p', location: 'United States', dataTypes: 'd' },\n  { name: 'B', purpose: 'q', location: '[VERIFY]', dataTypes: 'd' },";
  assert.deepEqual(parseSubprocessors(ok), [{ name: 'A, Inc.', location: 'United States' }, { name: 'B', location: '[VERIFY]' }]);
  assert.throws(() => parseSubprocessors('  { name: "A", purpose: "p", location: "x", dataTypes: "d" },'), /parsed/);
});

test('the real subprocessors.ts parses completely', () => {
  const rows = parseSubprocessors(readFileSync(join(root, 'src/lib/subprocessors.ts'), 'utf8'));
  assert.ok(rows.length > 0);
  assert.ok(rows.some((r) => r.name === 'Vapi Inc.'));
});

test('valid entries pass', () => {
  assert.deepEqual(check([base]), []);
  assert.deepEqual(check([approved]), []);
});

test('unknown, duplicate and bad-status entries fail', () => {
  assert.match(check([{ ...base, processor: 'Nobody' }]).join(), /not on the public/);
  assert.match(check([base, base]).join(), /duplicate/);
  assert.match(check([{ ...base, status: 'done' }]).join(), /status must be one of/);
});

test('a missing TIA file fails, and progress without a file fails', () => {
  assert.match(validateTracker({ schema: 1, entries: [base] }, procs, () => false).join(), /does not exist/);
  assert.match(check([{ processor: 'Vapi Inc.', status: 'in_progress' }]).join(), /needs a "tia" file/);
});

test('a real conclusion is refused unless approved', () => {
  assert.match(check([{ ...base, conclusion: 'proceed' }]).join(), /only allowed when status is "approved"/);
  assert.match(check([{ ...base, conclusion: 'fine' }]).join(), /conclusion must be/);
});

test('approved needs reviewer, dates, counsel ref, mechanism and conclusion', () => {
  for (const [field, value, re] of [
    ['reviewer', null, /reviewer/], ['reviewDate', '10/01/2027', /reviewDate/], ['nextReview', null, /nextReview/],
    ['counselRef', 'TODO(counsel)', /counselRef/], ['mechanism', 'TODO(counsel)', /mechanism/], ['conclusion', 'TODO(counsel)', /conclusion/],
  ]) assert.match(check([{ ...approved, [field]: value }]).join(), re, field);
  assert.match(check([{ ...approved, nextReview: '2027-01-10' }]).join(), /after reviewDate/);
});

test('table lists every processor, defaults to not_started and escapes pipes', () => {
  const t = renderTable(procs, { schema: 1, entries: [base] });
  assert.match(t, /2 listed: 1 not_started, 0 in_progress, 1 drafted_pending_counsel, 0 approved\./);
  assert.match(t, /\| Acme \\\| Co \| \[VERIFY\] \| not_started \|/);
});

test('applyBlock replaces only the generated block and needs the markers', () => {
  assert.equal(applyBlock(`a\n${BEGIN}\nold\n${END}\nz`, 'NEW'), `a\n${BEGIN}\nNEW\n${END}\nz`);
  assert.throws(() => applyBlock('no markers', 'x'), /markers/);
});

test('repository tracker is valid and its table is fresh', () => {
  const read = (p) => readFileSync(join(root, p), 'utf8');
  const processors = parseSubprocessors(read('src/lib/subprocessors.ts'));
  const tracker = JSON.parse(read('docs/compliance/tia/tracker.json'));
  assert.deepEqual(validateTracker(tracker, processors, (p) => existsSync(join(root, p))), []);
  const readme = read('docs/compliance/tia/README.md');
  assert.equal(applyBlock(readme, renderTable(processors, tracker)), readme);
});

test('every repository path cited in vapi.md exists', () => {
  const doc = readFileSync(join(root, 'docs/compliance/tia/vapi.md'), 'utf8');
  const cited = [...new Set([...doc.matchAll(/`([A-Za-z0-9_.\-/]+\.(?:ts|tsx|md|json|sql|mjs))`/g)].map((m) => m[1]))]
    .filter((p) => p.includes('/') && !p.startsWith('api.'));
  assert.ok(cited.length >= 10);
  const missing = cited.filter((p) => !existsSync(join(root, p)) && !existsSync(join(root, 'docs/compliance/tia', p)));
  assert.deepEqual(missing, []);
});

test('vapi.md never states a legal conclusion as fact', () => {
  const doc = readFileSync(join(root, 'docs/compliance/tia/vapi.md'), 'utf8');
  assert.match(doc, /TODO\(counsel\)/);
  assert.doesNotMatch(doc, /\b(is|are) (lawful|compliant|adequate|GDPR-compliant)\b/i);
});
