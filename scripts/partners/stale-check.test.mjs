// node --test scripts/partners/stale-check.test.mjs   (npm run test:scripts:partners)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateRows, isPlaceholder, main, parseTable } from './stale-check.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NOW = new Date('2026-12-06T00:00:00Z');
const table = (rows, header = '| Platform | State | Owner | Last verified | Next action date | Notes |') =>
  [header, '|---|---|---|---|---|---|', ...rows].join('\n');
const row = (p, owner, lv, next) => `| ${p} | state | ${owner} | ${lv} | ${next} | n |`;
const codes = (md, now = NOW, max) => evaluateRows(parseTable(md).rows, now, max).map((r) => r.problems.map((p) => p.code));

test('60-day boundary: 60 days old is fine, 61 is stale', () => {
  const md = table([row('A', 'Ana', '2026-10-07', '2027-01-01'), row('B', 'Bo', '2026-10-06', '2027-01-01')]);
  assert.deepEqual(codes(md), [[], ['stale']]);
  assert.equal(evaluateRows(parseTable(md).rows, NOW)[0].ageDays, 60);
});

test('--max-days changes the limit', () => {
  const md = table([row('A', 'Ana', '2026-11-20', '2027-01-01')]);
  assert.deepEqual(codes(md, NOW, 60), [[]]);
  assert.deepEqual(codes(md, NOW, 10), [['stale']]);
});

test('placeholders, bad dates and future dates are problems of their own kind', () => {
  const md = table([
    row('A', 'Ana', 'TODO(owner)', '2027-01-01'),
    row('B', 'Ana', '', '2027-01-01'),
    row('C', 'Ana', 'yesterday', '2027-01-01'),
    row('D', 'Ana', '2026-02-30', '2027-01-01'),
    row('E', 'Ana', '2026-12-07', '2027-01-01'),
    row('F', 'Ana', '2026-12-06', '2027-01-01'),
  ]);
  assert.deepEqual(codes(md), [['never-verified'], ['never-verified'], ['invalid-date'], ['invalid-date'], ['future-date'], []]);
});

test('next action date: overdue is a problem, today is not, unset is only a note', () => {
  const md = table([row('A', 'Ana', '2026-12-01', '2026-12-05'), row('B', 'Ana', '2026-12-01', '2026-12-06'), row('C', 'Ana', '2026-12-01', 'TODO(owner)'), row('D', 'Ana', '2026-12-01', 'soon')]);
  const r = evaluateRows(parseTable(md).rows, NOW);
  assert.deepEqual(r.map((x) => x.problems.map((p) => p.code)), [['next-action-overdue'], [], [], ['next-action-invalid']]);
  assert.deepEqual(r[2].notes.map((n) => n.code), ['next-action-unset']);
});

test('owner TBD / TODO is a note, a name is not', () => {
  const r = evaluateRows(parseTable(table([row('A', 'TBD', '2026-12-01', '2027-01-01'), row('B', 'TODO(owner)', '2026-12-01', '2027-01-01'), row('C', 'Mina K.', '2026-12-01', '2027-01-01')])).rows, NOW);
  assert.deepEqual(r.map((x) => x.notes.map((n) => n.code)), [['owner-unassigned'], ['owner-unassigned'], []]);
});

test('parser: column order is free, markup is stripped, escaped pipes stay in the cell, other tables are ignored', () => {
  const md = [
    '| Other | Thing |', '|---|---|', '| x | y |', '',
    '| Notes | Next action date | Owner | **Last verified** | Platform |', '|---|---|---|---|---|',
    '| a \\| b | 2027-01-01 | Ana | `2026-12-01` | **ServiceTitan** |',
    '',
    'trailing text',
  ].join('\n');
  const { rows, errors } = parseTable(md);
  assert.deepEqual(errors, []);
  assert.deepEqual(rows.map((r) => [r.platform, r.owner, r.lastVerified, r.nextAction]), [['ServiceTitan', 'Ana', '2026-12-01', '2027-01-01']]);
});

test('parser: missing column, no table, or empty table are errors; fenced tables are ignored', () => {
  assert.equal(parseTable('| Platform | Owner |\n|---|---|\n| a | b |').errors.length, 1);
  assert.equal(parseTable('no table here').errors.length, 1);
  assert.equal(parseTable(table([])).errors.length, 1);
  assert.equal(parseTable('```\n' + table([row('A', 'Ana', '2026-12-01', '2027-01-01')]) + '\n```').rows.length, 0);
});

test('isPlaceholder', () => {
  for (const v of ['', 'TBD', 'tbd', 'TODO(owner)', 'todo', '-', '—', 'N/A', '**TBD**']) assert.equal(isPlaceholder(v), true, v);
  for (const v of ['2026-12-01', 'Ana', 'Mina K.']) assert.equal(isPlaceholder(v), false, v);
});

// ------------------------------------------------------------------------------------------------ CLI
function run(args, md) {
  const dir = mkdtempSync(path.join(tmpdir(), 'partners-'));
  const keep = { log: console.log, error: console.error };
  const out = [];
  console.log = console.error = (...a) => out.push(a.join(' '));
  try {
    if (md !== undefined) writeFileSync(path.join(dir, 'ps.md'), md);
    return { code: main(args, dir), out: out.join('\n') };
  } finally { Object.assign(console, keep); rmSync(dir, { recursive: true, force: true }); }
}

test('CLI: default run lists problems but exits 0; --strict exits 1; clean table exits 0 under --strict', () => {
  const bad = table([row('Old', 'Ana', '2026-01-01', '2027-01-01')]);
  const r = run(['--file', 'ps.md', '--now', '2026-12-06'], bad);
  assert.equal(r.code, 0);
  assert.match(r.out, /ps\.md:3\s+Old\s+\[stale\]/);
  assert.equal(run(['--file', 'ps.md', '--now', '2026-12-06', '--strict'], bad).code, 1);
  assert.equal(run(['--file', 'ps.md', '--now', '2026-12-06', '--strict'], table([row('Fresh', 'Ana', '2026-12-01', '2027-01-01')])).code, 0);
});

test('CLI: --json is machine readable', () => {
  const r = run(['--file', 'ps.md', '--now', '2026-12-06', '--json'], table([row('Old', 'Ana', '2026-01-01', '2027-01-01'), row('Fresh', 'Ana', '2026-12-01', '2027-01-01')]));
  const j = JSON.parse(r.out);
  assert.deepEqual([j.rows, j.flagged, j.results[0].problems[0].code], [2, 1, 'stale']);
});

test('CLI: tool errors exit 2 (missing file, unreadable table, bad arguments)', () => {
  assert.equal(run(['--file', 'nope.md']).code, 2);
  assert.equal(run(['--file', 'ps.md'], 'nothing').code, 2);
  assert.equal(run(['--now', '31-12-2026']).code, 2);
  assert.equal(run(['--max-days', '0']).code, 2);
  assert.equal(run(['--bogus']).code, 2);
});

// ------------------------------------------------------------------------------------------------ the real file
test('docs/partner-status.md has the expected columns and every row names a platform', () => {
  const md = readFileSync(path.resolve(HERE, '..', '..', 'docs', 'partner-status.md'), 'utf8');
  const { rows, errors } = parseTable(md);
  assert.deepEqual(errors, []);
  assert.equal(rows.length >= 8, true);
  assert.equal(rows.every((r) => r.platform.length > 1), true);
  for (const name of ['ServiceTitan', 'Housecall Pro', 'Jobber', 'QuickBooks', 'Google', 'HubSpot', 'Microsoft', 'Cross-cutting']) {
    assert.ok(rows.some((r) => r.platform === name), name);
  }
});
