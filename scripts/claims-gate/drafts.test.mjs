// node --test scripts/claims-gate/drafts.test.mjs
// Guards docs/compliance/claims-register.drafts.json: drafts must stay drafts (never loaded as evidence, never
// presented as real), and must not already appear in the live register.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateRegister } from './register.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const drafts = read('docs/compliance/claims-register.drafts.json');
const live = read('docs/claims-register.json');

test('every draft evidence field is still a TODO(owner) placeholder (no fake evidence)', () => {
  assert.ok(drafts.claims.length >= 1);
  for (const c of drafts.claims) {
    for (const k of ['type', 'url', 'owner', 'issuedAt', 'expiresAt']) {
      assert.match(String(c.evidence?.[k]), /^TODO\(owner\)/, `${c.id}.evidence.${k} must stay TODO(owner) until real proof exists`);
    }
  }
});

test('drafts fail the live validator, so they can never silently count as evidence', () => {
  const { errors } = validateRegister({ version: 1, claims: drafts.claims, exemptions: [] }, new Date('2026-12-06T00:00:00Z'));
  assert.ok(errors.some((e) => /evidence\.url/.test(e)));
});

test('draft ids are not already in the live register, and the live register stays valid', () => {
  const liveIds = new Set([...live.claims, ...(live.exemptions ?? [])].map((e) => e.id));
  for (const c of drafts.claims) assert.ok(!liveIds.has(c.id), `${c.id} is already live; remove it from the drafts`);
  assert.deepEqual(validateRegister(live, new Date('2026-12-06T00:00:00Z')).errors, []);
});
