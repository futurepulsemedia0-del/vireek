import { describe, expect, it } from 'vitest';
import { HANDS_FREE_MAX_WORDS, buildHandsFreeChunks, clampIndex, nextIndex, prevIndex, progress, splitLine } from './handsFree';

const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(' ');

describe('splitLine', () => {
  it('keeps a short line whole', () => expect(splitLine('Gas smell reported.')).toEqual(['Gas smell reported.']));
  it('splits at sentence ends and never exceeds the limit', () => {
    const parts = splitLine(`${words(20)}. ${words(20)}. ${words(20)}.`, 120);
    expect(parts.length > 1).toBe(true);
    expect(parts.every((p) => p.length <= 120)).toBe(true);
  });
  it('hard-cuts a very long word run without losing text', () => {
    const long = 'x'.repeat(450);
    const parts = splitLine(long, 200);
    expect(parts.join('')).toBe(long);
  });
  it('returns nothing for blank input', () => expect(splitLine('   \n ')).toEqual([]));
  it('keeps every word', () => {
    const text = `${words(60)}. ${words(60)}.`;
    expect(splitLine(text, 100).join(' ').split(' ').length).toBe(text.split(/\s+/).length);
  });
});

describe('buildHandsFreeChunks', () => {
  it('always keeps the safety line even when it is over the word budget', () => {
    const chunks = buildHandsFreeChunks([{ text: words(HANDS_FREE_MAX_WORDS + 40), priority: 1 }, { text: 'Customer: Ann', priority: 2 }]);
    expect(chunks.join(' ').includes('w0')).toBe(true);
    expect(chunks.join(' ').includes('Customer')).toBe(false);
  });
  it('speaks in priority order', () => {
    expect(buildHandsFreeChunks([{ text: 'second', priority: 3 }, { text: 'first', priority: 1 }])).toEqual(['first', 'second']);
  });
  it('is shorter than the 60 s on-screen brief', () => expect(HANDS_FREE_MAX_WORDS < 150).toBe(true));
});

describe('cursor', () => {
  it('moves and clamps', () => {
    expect(nextIndex({ index: 0, total: 2 })).toBe(1);
    expect(nextIndex({ index: 1, total: 2 })).toBeNull();
    expect(prevIndex({ index: 0, total: 2 })).toBe(0);
    expect(clampIndex(9, 3)).toBe(2);
    expect(clampIndex(-4, 3)).toBe(0);
    expect(clampIndex(1, 0)).toBe(0);
  });
  it('reports a 1-based position', () => {
    expect(progress({ index: 0, total: 3 })).toEqual({ position: 1, total: 3 });
    expect(progress({ index: 0, total: 0 })).toEqual({ position: 0, total: 0 });
  });
});
