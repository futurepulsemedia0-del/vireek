// node --test scripts/gameday/lib/staging-guard.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkStaging, projectRefOf } from './staging-guard.mjs';

const REF = 'stagingref000000001';
const good = () => ({
  argv: ['--i-am-on-staging'],
  env: { STAGING_PROJECT_REF: REF, PRODUCTION_PROJECT_REFS: 'prodref00000000001' },
  targets: { functions: `https://${REF}.supabase.co/functions/v1`, db: `postgres://postgres:pw@db.${REF}.supabase.co:5432/postgres` },
});

test('accepts a fully matching staging setup', () => {
  const r = checkStaging(good());
  assert.equal(r.ok, true, r.reasons.join('; '));
  assert.equal(r.ref, REF);
});

test('refuses without the flag, without STAGING_PROJECT_REF, and with no target', () => {
  assert.equal(checkStaging({ ...good(), argv: [] }).ok, false);
  const noRef = good(); delete noRef.env.STAGING_PROJECT_REF;
  assert.equal(checkStaging(noRef).ok, false);
  assert.equal(checkStaging({ ...good(), targets: {} }).ok, false);
});

test('refuses a target that points at another project', () => {
  const g = good(); g.targets.functions = 'https://otherref0000000001.supabase.co/functions/v1';
  const r = checkStaging(g);
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /does not match STAGING_PROJECT_REF/);
});

test('refuses when the staging ref is also listed as production', () => {
  const g = good(); g.env.PRODUCTION_PROJECT_REFS = REF;
  assert.equal(checkStaging(g).ok, false);
});

test('refuses production hosts, localhost, custom domains, http', () => {
  for (const url of ['https://api.vireek.com/functions/v1', 'http://localhost:54321/functions/v1', 'https://example.com', `http://${REF}.supabase.co/functions/v1`]) {
    const g = good(); g.targets = { functions: url };
    assert.equal(checkStaging(g).ok, false, url);
  }
});

test('pooler URLs resolve their ref from the username', () => {
  assert.equal(projectRefOf('postgres://postgres.abc12345678:pw@aws-0-eu-central-1.pooler.supabase.com:6543/postgres')?.ref, 'abc12345678');
  const g = good(); g.targets = { db: `postgres://postgres.${REF}:pw@aws-0-eu-central-1.pooler.supabase.com:6543/postgres` };
  assert.equal(checkStaging(g).ok, true);
  g.targets = { db: 'postgres://postgres.prodref00000000001:pw@aws-0-eu-central-1.pooler.supabase.com:6543/postgres' };
  assert.equal(checkStaging(g).ok, false);
});

test('garbage input never throws and never passes', () => {
  assert.equal(checkStaging().ok, false);
  assert.equal(checkStaging({ argv: ['--i-am-on-staging'], env: { STAGING_PROJECT_REF: REF }, targets: { x: 'not a url' } }).ok, false);
});
