// node --test scripts/compliance/do-not-sell-share.test.mjs
// Guards docs/privacy/do-not-sell-share.md against drift: cited paths exist, every flow row is complete,
// and the public /ccpa wording it quotes is still what the page says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const doc = readFileSync(join(root, 'docs/privacy/do-not-sell-share.md'), 'utf8');
const rows = doc.split('\n').filter((l) => /^\| F\d+ \|/.test(l)).map((l) => l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim()));

test('inventory has the 9-column rows F1..F13 in order', () => {
  assert.equal(rows.length, 13);
  rows.forEach((r, i) => { assert.equal(r.length, 9, `row F${i + 1}`); assert.equal(r[0], `F${i + 1}`); });
});

test('every row has a risk label and non-empty evidence', () => {
  for (const r of rows) {
    assert.match(r[7].replace(/\*/g, ''), /^(Low|Possible|Counsel)$/, r[0]);
    assert.ok(r[8].length > 3, `${r[0]} evidence`);
  }
});

test('rows with a non-Low risk name a control or an open owner/counsel fact', () => {
  for (const r of rows.filter((x) => !/Low/.test(x[7]))) assert.ok(r[6].length > 10, `${r[0]} control column`);
});

test('every repository path cited exists', () => {
  const cited = [...new Set([...doc.matchAll(/`([A-Za-z0-9_.\-/]+\.(?:ts|tsx|md|json|sql|mjs|html))`/g)].map((m) => m[1]))].filter((p) => p.includes('/') || p === 'index.html');
  assert.ok(cited.length >= 20);
  assert.deepEqual(cited.filter((p) => !existsSync(join(root, p))), []);
});

test('the decision table and open-decision markers are present', () => {
  assert.match(doc, /Public notice page \| \*\*Not added\.\*\*/);
  assert.match(doc, /toggle \| \*\*Not built\.\*\*/);
  assert.match(doc, /TODO\(counsel\)/);
  assert.match(doc, /TODO\(owner\)/);
  for (const line of doc.split('\n').filter((l) => /\bVireek (does not|doesn't) sell\b/i.test(l))) {
    assert.match(line, /\b(says|states|quot)/i, 'the public claim may only be reported, never asserted by this document');
  }
});

test('the public /ccpa wording quoted here still matches the page', () => {
  const page = readFileSync(join(root, 'src/components/sections/CcpaContent.tsx'), 'utf8').replace(/\s+/g, ' ');
  assert.ok(page.includes('There is currently nothing to opt out of'));
  assert.ok(doc.includes('There is currently nothing to opt out of'));
  assert.ok(existsSync(join(root, 'src/pages/CcpaPage.tsx')));
});

test('F2 claim: no advertising tags in index.html or vercel.json', () => {
  const re = /fbq\(|connect\.facebook\.net|googleadservices|doubleclick|ads\.linkedin|analytics\.tiktok|bat\.bing|clarity\.ms/i;
  for (const f of ['index.html', 'vercel.json']) assert.doesNotMatch(readFileSync(join(root, f), 'utf8'), re, f);
});

test('F4/F5 claim: ads-conversions and marketing-track still have no consent or GPC check', () => {
  // If this fails, someone added a control: update F4/F5 and the decision table, then adjust this guard.
  for (const f of ['supabase/functions/ads-conversions/index.ts', 'supabase/functions/marketing-track/index.ts']) {
    assert.doesNotMatch(readFileSync(join(root, f), 'utf8'), /consent|gpc|globalPrivacyControl|opt_?out|suppress/i, f);
  }
});
