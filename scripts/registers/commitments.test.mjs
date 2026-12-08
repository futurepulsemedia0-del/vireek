// node --test scripts/registers/commitments.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateRegister, evaluateCoverage, detectTopics } from './commitments-lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const CLI = join(HERE, 'check-commitments.mjs');
const NOW = new Date('2026-12-06T00:00:00Z');

const real = (over = {}) => ({
  id: 'north-plumbing-msa', customer: 'North Plumbing LLC', types: ['sla', 'dpa'], summary: 'Transcribed test row for unit tests only.',
  source: { document: 'Signed MSA', link: 'https://docs.vireek.test/north-msa.pdf', signedOn: '2026-03-01' },
  contractFiles: ['north.md'], owner: 'Compliance owner', reviewedOn: '2026-11-01', ...over,
});
const example = (over = {}) => ({ ...real({ id: 'example-x', example: true, exampleNote: 'Documentation only, invented values.' }), ...over });
const reg = (...commitments) => ({ version: 1, commitments });

test('shipped register is valid, has only example rows, and is empty of real commitments', () => {
  const r = JSON.parse(readFileSync(join(ROOT, 'docs/registers/commitments.json'), 'utf8'));
  const v = validateRegister(r, NOW);
  assert.deepEqual(v.errors, []);
  assert.ok(r.commitments.length >= 1 && r.commitments.every((e) => e.example === true));
  assert.ok(v.warnings.some((w) => /no real commitments/.test(w)));
});

test('validateRegister: structural errors', () => {
  assert.ok(validateRegister(null).errors.length);
  assert.ok(validateRegister({ version: 2, commitments: [] }).errors.some((e) => /version/.test(e)));
  assert.ok(validateRegister({ version: 1 }).errors.some((e) => /commitments/.test(e)));
  assert.ok(validateRegister(reg(real(), real()), NOW).errors.some((e) => /duplicate id/.test(e)));
  assert.ok(validateRegister(reg(real({ types: ['nope'] })), NOW).errors.some((e) => /types/.test(e)));
  assert.ok(validateRegister(reg(real({ source: { ...real().source, link: 'http://x.test/a' } })), NOW).errors.some((e) => /https/.test(e)));
  assert.ok(validateRegister(reg(real({ source: { ...real().source, signedOn: '2030-01-01' } })), NOW).errors.some((e) => /future/.test(e)));
  assert.ok(validateRegister(reg(real({ source: { ...real().source, signedOn: '2026-02-30' } })), NOW).errors.some((e) => /signedOn/.test(e)));
  assert.ok(validateRegister(reg(real({ terms: { uptimePct: 120 } })), NOW).errors.some((e) => /uptimePct/.test(e)));
});

test('validateRegister: real rows cannot hold placeholders or example links; example rows need a note', () => {
  assert.ok(validateRegister(reg(real({ owner: 'TODO(owner)' })), NOW).errors.some((e) => /placeholder/.test(e)));
  assert.ok(validateRegister(reg(real({ summary: 'TBD from the signed order form' })), NOW).errors.some((e) => /placeholder/.test(e)));
  assert.ok(validateRegister(reg(real({ source: { ...real().source, link: 'https://example.com/x.pdf' } })), NOW).errors.some((e) => /example\.com/.test(e)));
  assert.ok(validateRegister(reg(real({ id: 'example-fake' })), NOW).errors.some((e) => /example": true/.test(e)));
  assert.ok(validateRegister(reg(example({ exampleNote: undefined })), NOW).errors.some((e) => /exampleNote/.test(e)));
  assert.deepEqual(validateRegister(reg(example({ owner: 'TODO(owner)' })), NOW).errors, []);
});

test('detectTopics: SLA / DPA / residency, and "region" alone is not residency', () => {
  assert.deepEqual(detectTopics('Vireek shall meet the SLA in Schedule B.'), ['sla']);
  assert.deepEqual(detectTopics('The Data Processing Addendum applies.'), ['dpa']);
  assert.deepEqual(detectTopics('Customer data will be hosted only in the EU. Data residency applies.'), ['residency']);
  assert.deepEqual(detectTopics('We operate in every region. Payment is net 30.'), []);
  assert.deepEqual(detectTopics('SLA, DPA and data residency are all covered.').sort(), ['dpa', 'residency', 'sla']);
});

test('evaluateCoverage: mention without a real entry fails; example rows never cover', () => {
  const files = [{ path: 'north.md', text: 'This agreement includes an SLA.' }];
  assert.equal(evaluateCoverage(files, reg()).violations[0].code, 'no-entry');
  const onlyExample = reg(example({ contractFiles: ['north.md'] }));
  assert.equal(evaluateCoverage(files, onlyExample).violations[0].code, 'no-entry');
});

test('evaluateCoverage: real entry covers only the topics it lists', () => {
  const files = [{ path: 'north.md', text: 'SLA applies. See the DPA. Data residency: EU.' }];
  const r = evaluateCoverage(files, reg(real({ types: ['sla', 'dpa'] })));
  assert.equal(r.violations.length, 1);
  assert.equal(r.violations[0].code, 'topic-missing');
  assert.match(r.violations[0].message, /residency/);
  const ok = evaluateCoverage(files, reg(real({ types: ['sla', 'dpa', 'residency'] })));
  assert.deepEqual(ok.violations, []);
  assert.equal(ok.covered.length, 1);
});

test('evaluateCoverage: files without mentions are skipped, paths are normalised, dangling entries reported', () => {
  const files = [{ path: 'sub\\quiet.md', text: 'Net 30 payment terms.' }, { path: './north.md', text: 'SLA.' }];
  const r = evaluateCoverage(files, reg(real({ types: ['sla'] }), real({ id: 'ghost', contractFiles: ['missing.md'] })));
  assert.deepEqual(r.violations, []);
  assert.deepEqual(r.skipped, ['sub/quiet.md']);
  assert.deepEqual(r.danglingEntries, ['ghost']);
});

function runCli(args) {
  const r = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr };
}
function fixture(register, contracts) {
  const dir = mkdtempSync(join(tmpdir(), 'commit-'));
  mkdirSync(join(dir, 'contracts'));
  writeFileSync(join(dir, 'register.json'), JSON.stringify(register));
  for (const [name, text] of Object.entries(contracts)) writeFileSync(join(dir, 'contracts', name), text);
  return ['--register', join(dir, 'register.json'), '--dir', join(dir, 'contracts'), '--today', '2026-12-06'];
}

test('CLI: shipped repo state passes (empty contracts folder is reported, not hidden)', () => {
  const r = runCli(['--today', '2026-12-06']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /commitments check OK/);
  assert.match(r.out, /0 contract files? scanned|has no contract files/);
});

test('CLI: contract mentioning SLA/DPA/residency without an entry exits 1', () => {
  const r = runCli(fixture(reg(), { 'north.md': 'Section 4: SLA. Section 9: data residency.' }));
  assert.equal(r.code, 1);
  assert.match(r.out, /north\.md mentions sla, residency/);
});

test('CLI: covered contract passes; broken register exits 1; unreadable register exits 2', () => {
  assert.equal(runCli(fixture(reg(real({ types: ['sla'] })), { 'north.md': 'SLA only.' })).code, 0);
  assert.equal(runCli(fixture({ version: 1, commitments: 'x' }, {})).code, 1);
  assert.equal(runCli(['--register', join(tmpdir(), 'nope-does-not-exist.json')]).code, 2);
  assert.equal(runCli(['--today', 'tomorrow']).code, 2);
});
