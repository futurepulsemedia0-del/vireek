import { describe, expect, it } from 'vitest';
import {
  MAX_DIFF_LINES, MAX_LINE_CHARS, MAX_SUMMARY_CHARS, MAX_TEXT_CHARS, contentToLines, diffLines, htmlToLines, joinLines, sha256Hex, splitStored, summarizeDiff,
} from './diff';

describe('htmlToLines', () => {
  it('keeps visible text per block and drops scripts, styles, comments, svg and attributes', () => {
    const html = `<html><head><title>Pricing &amp; plans</title><style>.a{color:red}</style></head><body>
      <!-- build 8f3a --><script nonce="abc123">window.x=1</script><svg><text>icon</text></svg>
      <h1 class="x9f">Pro</h1><p>$49 / month</p><ul><li>5 users</li><li>Phone support</li></ul><noscript>enable js</noscript></body></html>`;
    expect(htmlToLines(html)).toEqual(['Pricing & plans', 'Pro', '$49 / month', '5 users', 'Phone support']);
  });
  it('is stable when only volatile markup changes (nonce, class names)', () => {
    const a = '<div class="c1"><p>Starter $19</p></div><script nonce="1">a()</script>';
    const b = '<div class="zz"><p>Starter $19</p></div><script nonce="2">b()</script>';
    expect(htmlToLines(a)).toEqual(htmlToLines(b));
  });
  it('does not turn decoded entities into markup', () => {
    expect(htmlToLines('<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>')).toEqual(['<script>alert(1)</script>']);
  });
  it('decodes numeric entities and ignores invalid ones', () => {
    expect(htmlToLines('<p>&#36;10 &#x2014; ok &#xD800; &#0;</p>')).toEqual(['$10 — ok &#xD800; &#0;']);
  });
  it('does not treat <header> as <head>', () => {
    expect(htmlToLines('<header>Top bar</header><p>Body line</p>')).toEqual(['Top bar', 'Body line']);
  });
});

describe('contentToLines', () => {
  it('only normalises whitespace for plain text and JSON', () => {
    expect(contentToLines('  a   b \r\n\r\n<c>  ', 'text/plain')).toEqual(['a b', '<c>']);
    expect(contentToLines('{"a": 1}\n', 'application/json')).toEqual(['{"a": 1}']);
  });
});

describe('joinLines / splitStored', () => {
  it('round-trips and never exceeds the storage cap, cutting at a line boundary', () => {
    const lines = Array.from({ length: 5000 }, (_, i) => `line ${i} ${'x'.repeat(40)}`);
    const text = joinLines(lines);
    expect(text.length).toBeLessThanOrEqual(MAX_TEXT_CHARS);
    const back = splitStored(text);
    expect(back.every((l) => lines.includes(l))).toBe(true);
    expect(joinLines(['a b', 'c d'])).toBe('a b\nc d');
    expect(splitStored(null)).toEqual([]);
  });
});

describe('sha256Hex', () => {
  it('matches the known vector and is 64 lowercase hex chars', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await sha256Hex('x')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('diffLines', () => {
  it('reports added and removed lines, ignoring order', () => {
    const d = diffLines(['A', 'B', 'C'], ['C', 'B', 'D']);
    expect(d.added).toEqual(['D']);
    expect(d.removed).toEqual(['A']);
    expect(d).toMatchObject({ addedCount: 1, removedCount: 1, truncated: false });
  });
  it('counts duplicates as a multiset', () => {
    const d = diffLines(['A', 'A'], ['A']);
    expect(d.removed).toEqual(['A']);
    expect(d.added).toEqual([]);
  });
  it('is empty for identical input', () => {
    expect(diffLines(['A'], ['A'])).toMatchObject({ addedCount: 0, removedCount: 0, truncated: false });
  });
  it('caps stored lines and line length but keeps the true counts', () => {
    const next = Array.from({ length: MAX_DIFF_LINES + 50 }, (_, i) => `new ${i} ${'y'.repeat(500)}`);
    const d = diffLines([], next);
    expect(d.added).toHaveLength(MAX_DIFF_LINES);
    expect(d.added[0].length).toBeLessThanOrEqual(MAX_LINE_CHARS);
    expect(d.addedCount).toBe(MAX_DIFF_LINES + 50);
    expect(d.truncated).toBe(true);
  });
});

describe('summarizeDiff', () => {
  it('is short, readable and bounded', () => {
    const s = summarizeDiff(diffLines(['Pro $49'], ['Pro $59', 'New tier']));
    expect(s).toContain('2 lines added, 1 line removed.');
    expect(s).toContain('"Pro $59"');
    expect(s).toContain('"Pro $49"');
    const big = summarizeDiff(diffLines([], Array.from({ length: 50 }, (_, i) => `z${i} ${'q'.repeat(400)}`)));
    expect(big.length).toBeLessThanOrEqual(MAX_SUMMARY_CHARS);
  });
});
