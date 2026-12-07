// Guards docs/risk/insurance-register.md: it must stay a blank template that never claims coverage,
// never contains an invented amount, and only cites repository paths that exist.
// Run: node --test scripts/compliance/insurance-register.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const doc = readFileSync(resolve(ROOT, 'docs/risk/insurance-register.md'), 'utf8');

const section = (heading) => doc.split(heading)[1]?.split(/\n(?:## |### )/)[0] ?? '';
const tableRows = (text, firstCell) =>
  text.split('\n').filter((l) => new RegExp(`^\\|\\s*${firstCell}\\s*\\|`).test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));

test('states that it asserts no coverage', () => {
  assert.match(doc, /does NOT state that Vireek holds, has bound, has applied for, or has been quoted any insurance/);
});

test('no affirmative coverage claims', () => {
  const banned = [
    /\bVireek (is|are|was) (fully )?(insured|covered)\b/i,
    /\bwe (are|have been) (fully )?insured\b/i,
    /\bVireek (holds|carries|maintains|has) (a |an )?(active |current )?(cyber|E&O|errors|general liability|GL|D&O|tech)[^.\n|]{0,40}(polic|coverage|insurance)/i,
    /\bcoverage (is|has been) (in force|bound|active)\b/i,
  ];
  for (const re of banned) assert.doesNotMatch(doc, re, `matched ${re}`);
});

test('no invented amounts', () => {
  assert.doesNotMatch(doc, /(\$|USD|EUR|€|£)\s?\d/i);
  assert.doesNotMatch(doc, /\b\d[\d,.]*\s?(million|billion|[MB])\b\s*(limit|aggregate|per claim|retention)/i);
  assert.doesNotMatch(doc, /\b(limit|retention|premium)\s*(of|:|=)\s*\d/i);
});

test('all four lines appear in the policy register and every data cell is blank', () => {
  const sec = section('## 1. Policy register');
  for (const line of ['Cyber', 'Tech E&O', 'GL', 'D&O']) {
    const rows = tableRows(sec, line.replace(/[&]/g, '\\&'));
    assert.equal(rows.length, 1, `register row for ${line}`);
    for (const c of rows[0].slice(1)) assert.equal(c, '—', `non-blank register cell for ${line}: ${c}`);
  }
});

test('renewal, broker and claims tables ship blank', () => {
  for (const [heading, first] of [
    ['## 2. Renewal calendar', 'Cyber|Tech E&O|GL|D&O'],
    ['## 3. Broker and contacts', 'Broker|Carrier claims line \\(cyber\\)|Carrier claims line \\(E&O\\)|Breach counsel / forensics panel named in policy'],
    ['## 4. Notices and claims log', '—'],
  ]) {
    const rows = tableRows(section(heading), `(?:${first})`);
    assert.ok(rows.length >= 1, `rows in ${heading}`);
    for (const r of rows) for (const c of r.slice(1)) assert.equal(c, '—', `non-blank cell in ${heading}: ${c}`);
  }
});

test('exposure checklist is complete and every row is well formed', () => {
  const want = { V: 7, P: 6, D: 6, C: 3 };
  for (const [prefix, n] of Object.entries(want)) {
    for (let i = 1; i <= n; i++) {
      const rows = tableRows(doc, `${prefix}${i}`);
      assert.equal(rows.length, 1, `checklist row ${prefix}${i}`);
      const r = rows[0];
      assert.equal(r.length, 5, `${prefix}${i} has 5 cells`);
      for (const c of r) assert.ok(c.length > 0, `${prefix}${i} has an empty cell`);
      assert.equal(r[4], '[ ]', `${prefix}${i} starts unticked`);
    }
  }
});

test('checklist covers voice AI, payments and customer data', () => {
  for (const h of ['### 5.1 Voice AI', '### 5.2 Payments and money movement', '### 5.3 Customer and tenant data', '### 5.4 Corporate lines (D&O, GL)'])
    assert.ok(doc.includes(h), `missing ${h}`);
});

test('placeholders for owner and counsel are present', () => {
  assert.ok(doc.includes('TODO(owner)'));
  assert.ok(doc.includes('TODO(counsel)'));
});

test('every cited repo path exists', () => {
  const cited = new Set();
  for (const m of doc.matchAll(/`([^`\s]+)`/g)) {
    const p = m[1].replace(/[,.;:]+$/, '');
    if (/^(docs|src|supabase|scripts|public|\.github)\//.test(p)) cited.add(p);
  }
  assert.ok(cited.size >= 30, `expected many citations, got ${cited.size}`);
  const missing = [...cited].filter((p) => !existsSync(resolve(ROOT, p)));
  assert.deepEqual(missing, []);
});
