// node --test scripts/compliance/eu-cyber-mapping.test.mjs
// Keeps docs/compliance/eu-cyber-mapping.md honest: statuses match controls.json, cited paths exist,
// and the file never claims compliance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './validate-controls.mjs';

const doc = readFileSync(join(REPO_ROOT, 'docs/compliance/eu-cyber-mapping.md'), 'utf8');
const controls = JSON.parse(readFileSync(join(REPO_ROOT, 'docs/compliance/soc2/controls.json'), 'utf8')).controls;
const byId = new Map(controls.map((c) => [c.id, c]));

test('states up front that it is a draft and makes no compliance claim', () => {
  assert.match(doc.split('\n').slice(0, 8).join('\n'), /makes no claim that Vireek or any customer complies/i);
});

test('never claims compliance or certification', () => {
  assert.doesNotMatch(doc, /\b(is|are|we are|Vireek is)\s+(NIS2|DORA|CRA)[- ]?(compliant|certified)\b/i);
  assert.doesNotMatch(doc, /\b(complies|compliant) with (NIS2|DORA|the CRA)\b/i);
});

test('every cited control id exists and every quoted status matches controls.json', () => {
  const ids = [...new Set(doc.match(/\b[A-Z]{3}-\d{2}\b/g) ?? [])].filter((i) => !/^(CRA|EUR|CSI)-/.test(i));
  assert.ok(ids.length >= 15, 'expected the mapping to cite many controls');
  for (const id of ids) assert.ok(byId.has(id), `unknown control ${id}`);
  for (const m of doc.matchAll(/\b([A-Z]{3}-\d{2}) \((met|partial|missing)\)/g)) {
    assert.equal(byId.get(m[1]).status, m[2], `${m[1]} status drifted`);
  }
});

test('every backticked repo path exists', () => {
  const paths = [...doc.matchAll(/`((?:docs|scripts|supabase|src|public)\/[^`\s*]+)`/g)].map((m) => m[1]);
  assert.ok(paths.length >= 15);
  for (const p of paths) assert.ok(existsSync(join(REPO_ROOT, p)), `missing path ${p}`);
});

test('covers every NIS2 Art. 21(2) point (a) to (j)', () => {
  for (const l of 'abcdefghij') assert.ok(doc.includes(`| (${l}) |`), `missing (${l})`);
});

test('keeps legal conclusions with counsel and facts with the owner', () => {
  assert.match(doc, /\*\*\[COUNSEL\]\*\*/);
  assert.match(doc, /\*\*\[VERIFY\]\*\*/);
  assert.match(doc, /TODO\(owner\)/);
  assert.match(doc, /TODO\(counsel\)/);
});
