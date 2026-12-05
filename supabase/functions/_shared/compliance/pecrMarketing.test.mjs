// node --experimental-strip-types --no-warnings --test supabase/functions/_shared/compliance/pecrMarketing.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { decidePecrMarketing } from './pecrMarketing.ts';

const msg = { identifiesSender: true, hasValidOptOutAddress: true };
const soft = { detailsObtainedInSaleOrNegotiation: true, promotingOwnSimilarProducts: true, optOutOfferedAtCollection: true, noPriorRefusal: true };
const base = { channel: 'email', subscriber: 'individual', message: msg };

test('no consent and no soft opt-in: blocked', () => assert.equal(decidePecrMarketing(base).reason, 'no_consent'));
test('explicit consent allows', () => assert.equal(decidePecrMarketing({ ...base, latestConsent: { granted: true, occurredAt: '2026-01-01T00:00:00Z' } }).allowed, true));
test('withdrawal beats a complete soft opt-in', () => {
  const d = decidePecrMarketing({ ...base, latestConsent: { granted: false, occurredAt: '2026-01-01T00:00:00Z' }, softOptIn: soft });
  assert.deepEqual([d.allowed, d.reason], [false, 'withdrawn']);
});
test('complete soft opt-in allows, for email and sms', () => {
  for (const channel of ['email', 'sms']) assert.equal(decidePecrMarketing({ ...base, channel, softOptIn: soft }).reason, 'soft_opt_in');
});
test('each missing soft opt-in fact blocks and is named', () => {
  for (const k of Object.keys(soft)) {
    const d = decidePecrMarketing({ ...base, softOptIn: { ...soft, [k]: false } });
    assert.equal(d.allowed, false); assert.equal(d.reason, 'soft_opt_in_incomplete'); assert.equal(d.missing.length, 1);
  }
});
test('corporate subscriber: email allowed without consent, sms is not', () => {
  assert.equal(decidePecrMarketing({ ...base, subscriber: 'corporate' }).reason, 'corporate_subscriber_email');
  assert.equal(decidePecrMarketing({ ...base, subscriber: 'corporate', channel: 'sms' }).allowed, false);
});
test('unknown subscriber type is treated as individual', () => assert.equal(decidePecrMarketing({ ...base, subscriber: 'unknown' }).allowed, false));
test('message must identify sender and carry an opt-out, even with consent', () => {
  const c = { granted: true, occurredAt: '2026-01-01T00:00:00Z' };
  assert.equal(decidePecrMarketing({ ...base, latestConsent: c, message: { ...msg, identifiesSender: false } }).reason, 'message_missing_sender');
  assert.equal(decidePecrMarketing({ ...base, latestConsent: c, message: { ...msg, hasValidOptOutAddress: false } }).reason, 'message_missing_opt_out');
});
