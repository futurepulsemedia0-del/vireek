// node --test scripts/compliance/pia-docs.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './validate-controls.mjs';

const rd = (p) => readFileSync(join(REPO_ROOT, p), 'utf8');
test('PIA docs exist, stay honest and use TODO markers', () => {
  const reg = rd('docs/compliance/pia/register.md');
  assert.match(reg, /No PIA has been completed/);
  assert.doesNotMatch(reg, /\|\s*approved\s*\|/i);
  assert.match(rd('docs/compliance/pia/template.md'), /TODO\(counsel\)/);
  assert.match(rd('docs/compliance/pia/README.md'), /TODO\(counsel\)/);
});
test('every backticked path in the new docs exists (migration may be cited by number)', () => {
  for (const f of ['docs/compliance/pia/README.md', 'docs/compliance/pia/register.md', 'docs/compliance/law25-pecr-implementation.md']) {
    for (const m of rd(f).matchAll(/`((?:docs|scripts|supabase|src)\/[^`\s*<>]+)`/g)) assert.ok(existsSync(join(REPO_ROOT, m[1])), `${f}: ${m[1]}`);
  }
});
test('privacy officer is never published with placeholder data', async () => {
  const src = rd('src/lib/compliance/privacyOfficer.ts');
  assert.match(src, /PRIVACY_OFFICER: PrivacyOfficer \| null = null/);
});
