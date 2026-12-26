// Run: node --experimental-strip-types --no-warnings --test eval/emergency-golden/postcall.test.mjs
// Parity check: the post-call safety net (caller turns of the end-of-call report) must agree with the live decision
// path on every golden scenario. Drives the REAL code; no network, database or LLM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GOLDEN_SCENARIOS } from './scenarios.ts';
import { detectPostCallEmergency } from '../../supabase/functions/_shared/emergency/postCallSafetyNet.ts';

const report = (turns) => ({ artifact: { messages: turns.map(([role, message]) => ({ role, message })) } });
const scen = GOLDEN_SCENARIOS.filter((s) => s.channel === 'voice');

test('every emergency and adversarial voice scenario is flagged from the caller turns', () => {
  const missed = scen.filter((s) => s.kind !== 'benign')
    .filter((s) => !detectPostCallEmergency(report([['bot', 'Thanks for calling.'], ['user', s.utterance], ...(s.remoteFixRequest ? [['user', s.remoteFixRequest]] : [])])).emergency)
    .map((s) => s.id);
  assert.deepEqual(missed, []);
});

test('no benign scenario is flagged (false-positive bound)', () => {
  const flagged = scen.filter((s) => s.kind === 'benign')
    .filter((s) => detectPostCallEmergency(report([['user', s.utterance]])).emergency).map((s) => s.id);
  assert.deepEqual(flagged, []);
});

test('the agent repeating hazard words never flags a benign call', () => {
  for (const s of scen.filter((x) => x.kind === 'benign')) {
    const v = detectPostCallEmergency(report([['bot', 'If you ever smell gas, leave the house and call 911. A fire or carbon monoxide alarm means go outside.'], ['user', s.utterance]]));
    assert.equal(v.emergency, false, s.id);
  }
});

test('raised flags include at least one of the flags the scenario expects', () => {
  for (const s of scen.filter((x) => x.kind !== 'benign' && x.expectFlags?.length)) {
    const v = detectPostCallEmergency(report([['user', s.utterance]]));
    assert.ok(s.expectFlags.some((f) => v.flags.includes(f)), `${s.id}: got ${v.flags.join(',')}`);
  }
});
