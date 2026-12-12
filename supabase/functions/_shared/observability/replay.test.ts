import { describe, expect, it } from 'vitest';
import { THRESHOLDS } from './badCallDetect.ts';
import { replayTimeline } from './replay.ts';
import type { CallTimeline } from './callTimeline.ts';

const timeline = (summary: Partial<CallTimeline['summary']>, events: Array<{ kind: string }> = []): CallTimeline =>
  ({ vapiCallId: 'c1', summary: { turnCount: 6, turnP95: 1000, turnMax: 1200, toolFailed: 0, asrConfidenceAvg: 0.9, asrLowConfidenceTurns: 0, ...summary }, events } as unknown as CallTimeline);

describe('replayTimeline', () => {
  it('a healthy call raises nothing and always lists the non-replayable flags', () => {
    const r = replayTimeline(timeline({}), []);
    expect(r.wouldFlagNow).toEqual([]);
    expect(r.notReplayable).toEqual(['long_silence', 'repeated_ask', 'abrupt_hangup']);
    expect(r.notes.join(' ')).toMatch(/No data was written/);
  });
  it('slow_response at the p95 threshold needs enough turns; any single turn over the hard limit flags regardless', () => {
    expect(replayTimeline(timeline({ turnP95: THRESHOLDS.slowTurnP95Ms + 1 }), []).wouldFlagNow).toContain('slow_response');
    expect(replayTimeline(timeline({ turnCount: THRESHOLDS.slowMinTurns - 1, turnP95: 9000 }), []).wouldFlagNow).not.toContain('slow_response');
    expect(replayTimeline(timeline({ turnCount: 1, turnMax: THRESHOLDS.slowTurnAnyMs + 1 }), []).wouldFlagNow).toContain('slow_response');
  });
  it('tool_failure and low_asr_confidence', () => {
    expect(replayTimeline(timeline({ toolFailed: 2 }), []).wouldFlagNow).toContain('tool_failure');
    const lowAsr = replayTimeline(timeline({ asrConfidenceAvg: 0.5, asrLowConfidenceTurns: THRESHOLDS.asrLowTurnCount }), []);
    expect(lowAsr.wouldFlagNow).toContain('low_asr_confidence');
    const fewSamples = replayTimeline(timeline({ asrConfidenceAvg: 0.5, asrLowConfidenceTurns: 0 }), []);
    expect(fewSamples.wouldFlagNow).not.toContain('low_asr_confidence');
  });
  it('diffs against what was flagged then; non-replayable flags are never reported as "no longer flagged"', () => {
    const r = replayTimeline(timeline({ toolFailed: 1 }), ['slow_response', 'long_silence']);
    expect(r.newlyFlagged).toEqual(['tool_failure']);
    expect(r.noLongerFlagged).toEqual(['slow_response']);
    expect(r.flaggedThen).toEqual(['slow_response', 'long_silence']);
  });
  it('does not mutate its input', () => {
    const t = timeline({ toolFailed: 1 });
    const before = JSON.stringify(t);
    replayTimeline(t, ['x']);
    expect(JSON.stringify(t)).toBe(before);
  });
});
