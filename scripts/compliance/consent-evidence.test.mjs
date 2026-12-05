// node --experimental-strip-types --no-warnings --test scripts/compliance/consent-evidence.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './validate-controls.mjs';
import { validateEvidenceInput, missingEvidence, hashNoticeText } from '../../src/lib/compliance/consentEvidence.ts';

const ok = { regime: 'QC_LAW25', eventType: 'granted', basis: 'express', channel: 'email', purpose: 'Marketing emails about services', collectedVia: 'web_form', email: 'a@b.ca' };
test('valid input passes', () => assert.deepEqual(validateEvidenceInput(ok), []));
test('needs a contact reference', () => assert.equal(validateEvidenceInput({ ...ok, email: null })[0].field, 'contact'));
test('withdrawal and basis must agree', () => {
  assert.equal(validateEvidenceInput({ ...ok, eventType: 'withdrawn' })[0].field, 'basis');
  assert.equal(validateEvidenceInput({ ...ok, basis: 'withdrawn' })[0].field, 'basis');
  assert.deepEqual(validateEvidenceInput({ ...ok, eventType: 'withdrawn', basis: 'withdrawn' }), []);
});
test('soft opt-in is UK PECR only', () => assert.equal(validateEvidenceInput({ ...ok, basis: 'soft_opt_in' })[0].field, 'basis'));
test('bad hash and short idempotency key are rejected', () => {
  const f = validateEvidenceInput({ ...ok, noticeHash: 'XYZ', idempotencyKey: 'short' }).map((x) => x.field);
  assert.deepEqual(f.sort(), ['idempotencyKey', 'noticeHash']);
});
test('Quebec grant without notice, hash, separate request or language lists all four gaps', () => {
  const m = missingEvidence({ regime: 'QC_LAW25', eventType: 'granted', basis: 'express', purpose: 'x y z', noticeVersion: null, noticeHash: null, language: null, separateRequest: null, optOutOffered: null });
  assert.equal(m.length, 4);
});
test('complete Quebec grant has nothing missing; withdrawals never list gaps', () => {
  const h = 'a'.repeat(64);
  assert.deepEqual(missingEvidence({ regime: 'QC_LAW25', eventType: 'granted', basis: 'express', purpose: 'p p p', noticeVersion: 'v1', noticeHash: h, language: 'fr-CA', separateRequest: true, optOutOffered: null }), []);
  assert.deepEqual(missingEvidence({ regime: 'QC_LAW25', eventType: 'withdrawn', basis: 'withdrawn', purpose: 'p p p', noticeVersion: null, noticeHash: null, language: null, separateRequest: null, optOutOffered: null }), []);
});
test('UK soft opt-in without proof of opt-out offer is flagged', () => {
  const m = missingEvidence({ regime: 'UK_PECR', eventType: 'granted', basis: 'soft_opt_in', purpose: 'p p p', noticeVersion: 'v1', noticeHash: null, language: 'en', separateRequest: null, optOutOffered: false });
  assert.deepEqual(m, ['opt-out offered when details were collected']);
});
test('hash is stable SHA-256 hex', async () => {
  assert.equal(await hashNoticeText('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
test('migration is tenant-scoped, RLS-enabled, append-only and has no client write policy', () => {
  const sql = readFileSync(join(REPO_ROOT, 'supabase/migrations/20290312000000_privacy_consent_evidence.sql'), 'utf8');
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /user_id = public\.get_account_owner_id\(\)/);
  assert.doesNotMatch(sql, /FOR (INSERT|UPDATE|DELETE)/);
  assert.match(sql, /append-only/);
  assert.match(sql, /REVOKE ALL ON public\.privacy_consent_events FROM PUBLIC, anon, authenticated/);
});
