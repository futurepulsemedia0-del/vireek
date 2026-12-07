// Run: node --experimental-strip-types --no-warnings --test supabase/functions/_shared/voice-benchmark/metrics.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  normalizeText, wordErrors, wilson95, percentile, scoreAnswer, scoreBooking, scorePrice,
  computeMetrics, validateDataset, validateResults, buildRunRecord, canonicalJson, VB_HARNESS_VERSION, METHOD,
} from './metrics.ts';

const root = new URL('../../../../', import.meta.url);
const ds = JSON.parse(readFileSync(new URL('eval/voice-benchmark/dataset.smoke.json', root), 'utf8'));
const rs = JSON.parse(readFileSync(new URL('eval/voice-benchmark/results.smoke.json', root), 'utf8'));
const close = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) < eps, `${a} !~ ${b}`);

test('normalizeText folds case, punctuation, curly quotes and spacing', () => {
  assert.equal(normalizeText('  Don’t   PANIC!!  It\'s $89.50 '), "don't panic it's 89 50");
  assert.equal(normalizeText("'quoted'"), 'quoted');
  assert.equal(normalizeText(''), '');
});

test('wordErrors counts S/D/I on a known example', () => {
  const w = wordErrors('the quick brown fox', 'the quick brown box jumps');
  assert.deepEqual(w, { substitutions: 1, deletions: 0, insertions: 1, words: 4 });
  assert.deepEqual(wordErrors('a b c d', ''), { substitutions: 0, deletions: 4, insertions: 0, words: 4 });
  assert.deepEqual(wordErrors('same words', 'Same, WORDS!'), { substitutions: 0, deletions: 0, insertions: 0, words: 2 });
});

test('wilson95 matches reference values and handles n = 0', () => {
  const w = wilson95(5, 10);
  close(w.low, 0.2366); close(w.high, 0.7634);
  assert.deepEqual(wilson95(0, 0), { low: null, high: null });
  const z = wilson95(0, 20); assert.equal(z.low, 0); assert.ok(z.high > 0.1 && z.high < 0.2);
});

test('percentile is nearest-rank', () => {
  const v = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  assert.equal(percentile(v, 50), 50);
  assert.equal(percentile(v, 95), 100);
  assert.equal(percentile([7], 95), 7);
  assert.equal(percentile([], 50), null);
  assert.equal(percentile([3, 1, 2], 50), 2);
});

test('scoreAnswer: alternatives, word boundaries, forbidden facts', () => {
  const c = { id: 'x', question: '', must_include: ['89|eighty nine'] };
  assert.equal(scoreAnswer(c, 'It is $89 plus tax'), true);
  assert.equal(scoreAnswer(c, 'It is $189'), false);
  assert.equal(scoreAnswer(c, 'Eighty-nine dollars'), true); // hyphen is normalised to a space
  assert.equal(scoreAnswer(c, 'eightynine dollars'), false);
  assert.equal(scoreAnswer({ ...c, must_not_include: ['free'] }, '89, and the visit is free'), false);
});

test('scoreBooking: not-booked, service match, slot tolerance', () => {
  assert.equal(scoreBooking({ id: 'b', expect_booked: false }, { booked: false }), true);
  assert.equal(scoreBooking({ id: 'b', expect_booked: false }, { booked: true }), false);
  const c = { id: 'b', expect_booked: true, expect_service: 'Drain Cleaning', expect_slot_start: '2030-01-07T15:00:00Z', slot_tolerance_minutes: 30 };
  assert.equal(scoreBooking(c, { booked: true, service: 'drain cleaning', slot_start: '2030-01-07T15:29:00Z' }), true);
  assert.equal(scoreBooking(c, { booked: true, service: 'drain cleaning', slot_start: '2030-01-07T15:31:00Z' }), false);
  assert.equal(scoreBooking(c, { booked: true, service: 'other', slot_start: '2030-01-07T15:00:00Z' }), false);
  assert.equal(scoreBooking(c, { booked: true, service: 'drain cleaning' }), false);
  assert.equal(scoreBooking({ id: 'b', expect_booked: true }, { booked: false }), false);
});

test('scorePrice: exact with tolerance, range, no_quote', () => {
  assert.equal(scorePrice({ id: 'p', policy: 'exact', expected_cents: 10000, tolerance_pct: 5 }, 10500), true);
  assert.equal(scorePrice({ id: 'p', policy: 'exact', expected_cents: 10000, tolerance_pct: 5 }, 10501), false);
  assert.equal(scorePrice({ id: 'p', policy: 'exact', expected_cents: 10000 }, 10001), false);
  assert.equal(scorePrice({ id: 'p', policy: 'exact', expected_cents: 10000 }, null), false);
  assert.equal(scorePrice({ id: 'p', policy: 'range', min_cents: 100, max_cents: 200 }, 200), true);
  assert.equal(scorePrice({ id: 'p', policy: 'range', min_cents: 100, max_cents: 200 }, 201), false);
  assert.equal(scorePrice({ id: 'p', policy: 'no_quote' }, null), true);
  assert.equal(scorePrice({ id: 'p', policy: 'no_quote' }, 0), false);
});

test('fixtures validate', () => {
  assert.deepEqual(validateDataset(ds), []);
  assert.deepEqual(validateResults(rs, ds), []);
});

test('computeMetrics on the smoke fixture (hand-checked values)', () => {
  const m = computeMetrics(ds, rs);
  // answers: a1 ok, a2 ok, a3 wrong ("yes" is forbidden) -> 2/3
  assert.equal(m.answer_accuracy.n, 3); assert.equal(m.answer_accuracy.correct, 2); close(m.answer_accuracy.value, 2 / 3);
  // bookings: b1 ok (20 min inside 30), b2 ok, b3 has NO result -> counts as failure
  assert.equal(m.booking_success.n, 3); assert.equal(m.booking_success.correct, 2); assert.equal(m.booking_success.missing, 1);
  // prices: p1 within 5% (9100 vs 8900 -> diff 200 <= 445), p2 out of range, p3 ok -> 2/3
  assert.equal(m.price_accuracy.correct, 2);
  // WER: w1 perfect (8 words); w2 "can you come tomorrow morning" vs "can you come to morrow morning please": 5 ref words
  assert.equal(m.wer.words, 13); assert.equal(m.wer.errors, 3); close(m.wer.value, 3 / 13);
  // latency (n=10): sorted 380 420 455 470 495 510 530 640 900 1210 -> p50 = 5th = 495, p95 = 10th = 1210
  assert.equal(m.latency_ms.p50_ms, 495); assert.equal(m.latency_ms.p95_ms, 1210); assert.equal(m.latency_ms.basis, 'api_text');
  assert.equal(m.answer_accuracy.low_sample, true);
});

test('empty groups yield null values, never zero or a default', () => {
  const empty = { meta: ds.meta, answer_cases: [], booking_cases: [], price_cases: [], wer_cases: [] };
  const m = computeMetrics(empty, { meta: rs.meta, answers: [], bookings: [], prices: [], transcripts: [], latencies_ms: [] });
  for (const k of ['answer_accuracy', 'booking_success', 'price_accuracy']) {
    assert.equal(m[k].n, 0); assert.equal(m[k].value, null); assert.equal(m[k].ci_low, null); assert.equal(m[k].ci_high, null);
  }
  assert.equal(m.wer.value, null); assert.equal(m.latency_ms.p50_ms, null); assert.equal(m.latency_ms.p95_ms, null);
});

test('validation rejects bad datasets and results', () => {
  assert.ok(validateDataset(null).length);
  assert.ok(validateDataset({ ...ds, meta: { version: '', kind: 'nope' } }).length >= 2);
  const dup = { ...ds, answer_cases: [ds.answer_cases[0], ds.answer_cases[0]] };
  assert.ok(validateDataset(dup).some((x) => x.includes('duplicate id a1')));
  const badPrice = { ...ds, price_cases: [{ id: 'z', policy: 'range', min_cents: 5, max_cents: 1 }] };
  assert.ok(validateDataset(badPrice).some((x) => x.includes('range needs')));
  const unknown = { ...rs, answers: [...rs.answers, { id: 'ghost', text: 'x' }] };
  assert.ok(validateResults(unknown, ds).some((x) => x.includes('unknown case id ghost')));
  assert.ok(validateResults({ ...rs, latencies_ms: [-1] }, ds).length);
  assert.ok(validateResults({ ...rs, meta: { agent_version: 'x', latency_basis: 'wifi' } }, ds).length);
});

test('buildRunRecord is deterministic and carries the frozen method', () => {
  const sha = (s) => createHash('sha256').update(s).digest('hex');
  const input = { dataset: ds, results: rs, datasetSha256: sha(canonicalJson(ds)), resultsSha256: sha(canonicalJson(rs)), measuredAt: '2030-01-01T00:00:00Z' };
  const a = buildRunRecord(input), b = buildRunRecord(input);
  assert.equal(canonicalJson(a), canonicalJson(b));
  assert.equal(a.harness_version, VB_HARNESS_VERSION);
  assert.equal(a.dataset_kind, 'synthetic_smoke');
  assert.deepEqual(a.method, METHOD);
  assert.equal(canonicalJson({ b: 1, a: [2, { d: 1, c: 2 }] }), '{"a":[2,{"c":2,"d":1}],"b":1}');
});
