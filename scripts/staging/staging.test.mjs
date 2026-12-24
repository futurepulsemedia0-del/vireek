import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { test } from 'node:test';
import { anonKeyProblem, hostnameProblem, parseEnvFile, refProblem, secretProblems } from './lib.mjs';
import { stagingIco, stagingPng, stagingSvg } from './icons.mjs';
import { MASTER_D } from '../brand/master-symbol.mjs';

const REF = 'abcdefghijklmnopqrst';
const jwt = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;

test('hostname must not be production', () => {
  assert.equal(hostnameProblem('staging.example.test', {}), null);
  for (const host of ['vireek.com', 'app.vireek.com', 'staging.vireek.com', 'https://x.test', undefined]) {
    assert.ok(hostnameProblem(host, {}), String(host));
  }
  assert.equal(hostnameProblem('staging.vireek.com', { STAGING_ALLOW_VIREEK_SUBDOMAIN: 'true' }), null);
});

test('project ref and anon key must belong to staging', () => {
  assert.equal(refProblem(REF), null);
  assert.ok(refProblem('tagpfcwwxnmsmjneciqh'));
  assert.equal(anonKeyProblem(jwt({ ref: REF, role: 'anon' }), REF), null);
  assert.ok(anonKeyProblem(jwt({ ref: REF, role: 'service_role' }), REF));
  assert.ok(anonKeyProblem(jwt({ ref: 'other', role: 'anon' }), REF));
});

test('secrets file is checked before upload', () => {
  const origin = 'https://staging.example.test';
  const good = parseEnvFile(
    `DEPLOY_ENV=staging\nSITE_URL=${origin}\nAPP_URL=${origin}\nPUBLIC_APP_URL=${origin}\nQBO_ENVIRONMENT=sandbox\nGUSTO_ENVIRONMENT=sandbox\n`,
  );
  assert.deepEqual(secretProblems(good, 'staging.example.test'), []);
  for (const bad of [
    { STRIPE_SECRET_KEY: 'sk_live_1' },
    { SITE_URL: 'https://vireek.com' },
    { CORS_ALLOWED_ORIGINS: '*' },
    { APNS_KEY_P8: 'x' },
    { QBO_ENVIRONMENT: 'production' },
  ]) {
    assert.ok(secretProblems({ ...good, ...bad }, 'staging.example.test').length, JSON.stringify(bad));
  }
});

test('icons keep the master geometry and are valid images', () => {
  assert.ok(stagingSvg().includes(`d="${MASTER_D}"`));
  const png = stagingPng(96);
  assert.equal(png.readUInt32BE(16), 96);
  const idat = png.subarray(41, 41 + png.readUInt32BE(33));
  assert.equal(inflateSync(idat).length, 96 * (96 * 4 + 1));
  assert.equal(stagingIco().readUInt16LE(2), 1);
});
