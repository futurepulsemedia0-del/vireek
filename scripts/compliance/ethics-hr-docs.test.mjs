// Static guards for docs/governance/code-of-ethics.md and docs/hr/anti-harassment-policy.md.
// They keep both drafts honest: marked as drafts, placeholders instead of invented facts,
// no compliance or protection promises, and every repo path they cite actually exists.
// Run: node --test scripts/compliance/ethics-hr-docs.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ETHICS = 'docs/governance/code-of-ethics.md';
const HR = 'docs/hr/anti-harassment-policy.md';
const CHANNEL = 'docs/compliance/ethics-channel.md';
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');
const ethics = read(ETHICS);
const hr = read(HR);

const FORBIDDEN = [
  /\b(is|are|we are) (fully )?(legally )?compliant\b/i,
  /\bwe comply\b/i,
  /\bcertified\b(?! (?:or|nor))/i,
  /\bguarantee[sd]? (anonymity|protection|confidentiality|compliance)\b/i,
  /\b100% (safe|secure|confidential)\b/i,
];

for (const [name, doc] of [[ETHICS, ethics], [HR, hr]]) {
  test(`${name}: draft banner, placeholders, no invented contacts`, () => {
    assert.match(doc, /DRAFT: not approved/);
    assert.ok(doc.includes('TODO(owner)'), 'missing TODO(owner)');
    assert.ok(doc.includes('TODO(counsel)'), 'missing TODO(counsel)');
    assert.match(doc, /not legal advice/i);
    assert.doesNotMatch(doc, /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/i, 'no e-mail addresses');
    assert.doesNotMatch(doc, /https?:\/\//i, 'no URLs');
    assert.doesNotMatch(doc, /\+?\d[\d ()-]{8,}\d/, 'no phone numbers');
    for (const re of FORBIDDEN) assert.doesNotMatch(doc, re, `matched ${re}`);
  });
}

test('code of ethics: required sections, distinct from the code of conduct', () => {
  for (const h of ['## 1. How this differs', '## 2. Who it applies to', '### 3.1 We say what is true', '### 3.2 Our AI voice', '### 3.3 Customer data',
    '### 3.4 We treat people fairly', '### 3.5 We speak up', '## 6. Where each principle comes from', '## 7. Before any public use', '## 8. What the owner must supply']) {
    assert.ok(ethics.includes(h), `missing ${h}`);
  }
  assert.ok(ethics.includes('`CODE_OF_CONDUCT.md`'));
  assert.ok(ethics.includes(`\`${HR}\``));
  assert.ok(ethics.includes(`\`${CHANNEL}\``));
  assert.match(ethics, /never tells a person it is human/i);
  assert.match(ethics, /a claim is written as fact only while it is `verified`/i);
});

test('anti-harassment policy: required sections, links to the concerns channel, no invented time limits', () => {
  for (const h of ['## 1. Purpose and scope', '## 2. What it covers', '## 4. How to report', '## 5. What happens after a report',
    '## 6. Non-retaliation', '## 7. Confidentiality and records', '## 9. Annex A: jurisdiction table', '## 10. Open decisions']) {
    assert.ok(hr.includes(h), `missing ${h}`);
  }
  assert.ok(hr.includes(`\`${CHANNEL}\``), 'must link to the concerns channel');
  assert.match(hr, /no channel exists/i, 'must state honestly that the channel is not live');
  assert.match(hr, /Counsel must set the jurisdiction/);
  assert.match(hr, /do not promise anonymity or legal protection in writing/i);
  assert.doesNotMatch(hr, /\b\d+\s*(?:calendar |working |business )?(?:days?|hours?|weeks?|months?)\b/i, 'time targets must stay TODO placeholders');
});

test('every repo path cited in both docs exists', () => {
  const missing = [];
  for (const [name, doc] of [[ETHICS, ethics], [HR, hr]]) {
    for (const m of doc.matchAll(/`([A-Za-z0-9_.\-/]+\.(?:md|sql|mjs|ts|tsx|json|txt|toml))`/g)) {
      const p = m[1];
      if (!p.includes('/') && !/^[A-Z_]+\.md$/.test(p)) continue;
      if (!existsSync(resolve(ROOT, p))) missing.push(`${name}: ${p}`);
    }
  }
  assert.deepEqual(missing, []);
});
