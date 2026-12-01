// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { corpusWer, normalizeForWer, wordErrorRate } from './wer';

describe('wordErrorRate', () => {
  it('is 0 for identical text regardless of case and punctuation', () => {
    expect(wordErrorRate('The run capacitor is bad.', 'the run CAPACITOR is bad').wer).toBe(0);
  });
  it('counts substitution, deletion and insertion', () => {
    expect(wordErrorRate('a b c d', 'a x c d').edits).toBe(1);
    expect(wordErrorRate('a b c d', 'a c d').edits).toBe(1);
    expect(wordErrorRate('a b c d', 'a b c d e').edits).toBe(1);
    expect(wordErrorRate('a b c d', 'a b c d').refWords).toBe(4);
  });
  it('handles empty reference and empty hypothesis', () => {
    expect(wordErrorRate('', '').wer).toBe(0);
    expect(wordErrorRate('', 'hello').wer).toBe(1);
    expect(wordErrorRate('hello world', '').wer).toBe(1);
  });
  it('can exceed 1 with many insertions', () => {
    expect(wordErrorRate('a', 'a b c').wer).toBe(2);
  });
  it('treats digits and number words as different (documented limit)', () => {
    expect(wordErrorRate('45 minutes', 'forty five minutes').wer).toBeGreaterThan(0);
  });
  it('normalises Persian letter variants and ZWNJ', () => {
    const ref = 'کولر می\u200Cلرزد';
    const hyp = 'كولر می لرزد'; // Arabic kaf, plain space instead of ZWNJ
    expect(wordErrorRate(ref, hyp, 'fa').wer).toBe(0);
    expect(normalizeForWer(hyp)).not.toBe(normalizeForWer(ref)); // without lang the variants differ
  });
});

describe('corpusWer', () => {
  it('weights by reference words, not by clip', () => {
    const a = wordErrorRate('a b c d e f g h i j', 'a b c d e f g h i x'); // 1/10
    const b = wordErrorRate('a b', 'x y'); // 2/2
    expect(corpusWer([a, b])).toBeCloseTo(3 / 12, 10);
  });
  it('is null with no reference words', () => {
    expect(corpusWer([])).toBeNull();
    expect(corpusWer([wordErrorRate('', 'x')])).toBeNull();
  });
});
