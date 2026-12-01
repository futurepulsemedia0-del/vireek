// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { ON_DEVICE_SPIKE_FLAG, SpikeDisabledError, percentile, runSpike, type SpikeClip, type TranscriptionEngine } from './spikeRunner';

const clip = (id: string, over: Partial<SpikeClip> = {}): SpikeClip => ({
  id, lang: 'en', durationMs: 4000, reference: 'the run capacitor is bad', hasSafetyHazard: false, audioRef: `mem:${id}`, ...over,
});

function fakeClock(step: number) {
  let t = 0;
  return () => { t += step; return t; };
}

function engine(map: Record<string, string | Error | 'hang'>, calls: string[] = []): TranscriptionEngine {
  return {
    name: 'fake',
    load: async () => ({ modelBytes: 1234 }),
    transcribe: (c, signal) => {
      calls.push(c.id);
      const v = map[c.id];
      if (v === 'hang') return new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));
      if (v instanceof Error) return Promise.reject(v);
      return Promise.resolve(v ?? '');
    },
    dispose: async () => { calls.push('dispose'); },
  };
}

describe('runSpike gate', () => {
  it('refuses to run unless enabled is exactly true, and touches nothing', async () => {
    const calls: string[] = [];
    for (const enabled of [false, undefined as unknown as boolean, 'true' as unknown as boolean]) {
      await expect(runSpike({ engine: engine({}, calls), clips: [clip('a')], enabled })).rejects.toThrow(SpikeDisabledError);
    }
    expect(calls).toEqual([]);
    expect(ON_DEVICE_SPIKE_FLAG).toBe('on_device_inference_spike');
  });
});

describe('runSpike metrics', () => {
  it('computes WER, latency, real-time factor and triage', async () => {
    const clips = [
      clip('a', { reference: 'the run capacitor is bad' }),
      clip('b', { reference: 'I smell gas near the furnace', hasSafetyHazard: true }),
      clip('c', { reference: 'the filter is dirty', hasSafetyHazard: false }),
    ];
    const rep = await runSpike({
      engine: engine({ a: 'the run capacitor is bad', b: 'I smell gas near the furnace', c: 'the filter is dirty and smoke' }),
      clips, enabled: true, now: fakeClock(100),
    });
    expect(rep.succeeded).toBe(3);
    expect(rep.wer).toBeCloseTo(2 / 15, 10); // clip c has 2 insertions; reference words 5+6+4
    expect(rep.latencyMs.p50).toBe(100);
    expect(rep.realTimeFactor).toBeCloseTo(300 / 12000, 10);
    expect(rep.modelBytes).toBe(1234);
    expect(rep.safetyTriage).toEqual({ evaluated: 3, hazardClips: 1, hazardsFlagged: 1, recall: 1, falseAlarms: 1, notCovered: 0 });
    expect(rep.transcripts).toBeUndefined();
  });

  it('records timeouts and errors, keeps going, and always disposes', async () => {
    const calls: string[] = [];
    const rep = await runSpike({
      engine: engine({ a: 'hang', b: new Error('boom'), c: 'the run capacitor is bad' }, calls),
      clips: [clip('a'), clip('b'), clip('c')], enabled: true, perClipTimeoutMs: 5,
    });
    expect(rep.failures).toEqual([{ clipId: 'a', reason: 'timeout' }, { clipId: 'b', reason: 'error' }]);
    expect(rep.succeeded).toBe(1);
    expect(calls[calls.length - 1]).toBe('dispose');
  });

  it('includes transcripts only when asked', async () => {
    const rep = await runSpike({ engine: engine({ a: 'hello' }), clips: [clip('a')], enabled: true, includeTranscripts: true });
    expect(rep.transcripts).toEqual({ a: 'hello' });
  });

  it('marks languages without a triage list as not covered', async () => {
    const rep = await runSpike({ engine: engine({ a: 'x' }), clips: [clip('a', { lang: 'fa', reference: 'x' })], enabled: true });
    expect(rep.safetyTriage.notCovered).toBe(1);
    expect(rep.safetyTriage.recall).toBeNull();
  });
});

describe('percentile', () => {
  it('uses nearest rank', () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentile([10, 20, 30, 40], 50)).toBe(20);
    expect(percentile([10, 20, 30, 40], 95)).toBe(40);
  });
});
