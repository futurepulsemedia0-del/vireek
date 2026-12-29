import { describe, expect, it } from 'vitest';
import { buildChecklist, STEPS, type Signals } from '@/lib/gettingStarted';
import { byArea, tally, toMarkdown } from './activationScorecard';

const signals = (v: boolean | null) => Object.fromEntries(STEPS.map((s) => [s.key, v])) as Signals;
const owner = { isOwner: true, permissions: {} };

describe('activation scorecard', () => {
  it('scores only judged steps', () => {
    const t = tally(buildChecklist({ ...signals(false), job: true }, ['team'], owner));
    expect(t).toMatchObject({ pass: 1, fail: 8, open: 1, score: 11, openPct: 10 });
  });
  it('returns null instead of a fake score', () => {
    expect(tally(buildChecklist(signals(null), [], owner)).score).toBeNull();
  });
  it('covers every step once and exports markdown', () => {
    const steps = buildChecklist(signals(true), [], owner);
    expect(byArea(steps).reduce((a, x) => a + x.total, 0)).toBe(STEPS.length);
    expect(toMarkdown(steps).split('\n')).toHaveLength(STEPS.length);
  });
});
