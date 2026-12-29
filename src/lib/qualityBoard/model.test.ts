import { describe, expect, it } from 'vitest';
import { contrast, scorecard, toMarkdown } from './model';

describe('quality board model', () => {
  it('returns no score when nothing is judged', () => {
    expect(scorecard([{ domain: 'ux', status: 'NOTRUN' }])).toMatchObject({ score: null, unevaluated: 100 });
    expect(scorecard([]).unevaluated).toBe(0);
  });
  it('weights domains and ignores unevaluated items', () => {
    const rows = [{ domain: 'trust', status: 'PASS' }, { domain: 'content', status: 'FAIL' }, { domain: 'ux', status: 'DEFERRED' }];
    expect(scorecard(rows).score).toBe(83);
  });
  it('computes WCAG contrast', () => {
    expect(contrast('0 0 0', '255 255 255')).toBeCloseTo(21);
    expect(contrast('', '0 0 0')).toBeNull();
  });
  it('exports markdown', () => {
    expect(toMarkdown([{ domain: 'ux', status: 'PASS', priority: 'P1', title: 'T' }])).toContain('- [x] P1 ux: T — PASS');
  });
});
