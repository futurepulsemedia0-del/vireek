// supabase/functions/_shared/competitor-watch/diff.ts
//
// Pure helpers for the competitive-intelligence tracker: turn a fetched public page into stable text lines,
// hash it, and describe what changed. No I/O and no Deno globals, so it is unit-testable under Vitest.
//
// The diff is deliberately order-insensitive (a multiset of lines): pricing and changelog pages are lists, and a
// reshuffled card should not look like a rewrite. It is a change DETECTOR for a human, not a patch.

export const MAX_TEXT_CHARS = 150_000; // must match competitor_watch.content_text CHECK
export const MIN_TEXT_CHARS = 50; // below this the page is almost certainly an empty shell (client-rendered or blocked)
export const MAX_DIFF_LINES = 200; // per side, stored
export const MAX_LINE_CHARS = 300; // per stored diff line
export const MAX_SUMMARY_CHARS = 1000; // must match the summary CHECKs

const BLOCK_TAG =
  /<\/?(?:p|div|br|li|ul|ol|tr|td|th|table|thead|tbody|h[1-6]|section|article|header|footer|main|nav|aside|dd|dt|dl|pre|blockquote|form|figure|figcaption|hr|details|summary)\b[^>]*>/gi;

const NAMED_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', copy: '©' };

function decodeEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]{1,6});/gi, (m, h: string) => codePoint(parseInt(h, 16), m))
    .replace(/&#(\d{1,7});/g, (m, d: string) => codePoint(parseInt(d, 10), m))
    .replace(/&([a-z]{2,8});/gi, (m, n: string) => NAMED_ENTITIES[n.toLowerCase()] ?? m);
}

function codePoint(n: number, fallback: string): string {
  if (!Number.isInteger(n) || n < 1 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return fallback;
  return String.fromCodePoint(n);
}

const collapse = (s: string): string => s.replace(/[\s\u00a0]+/g, ' ').trim();

/**
 * Visible text of an HTML page as one trimmed line per block. Scripts, styles, comments, SVG and attribute values are
 * dropped, so nonces, tracking ids and class names cannot cause false changes.
 */
export function htmlToLines(html: string): string[] {
  const withoutNoise = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  // Keep the <title>: pricing pages often name the plan set there. (<head> was removed above on purpose.)
  const title = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html)?.[1];
  const body = withoutNoise.replace(BLOCK_TAG, '\n').replace(/<[^>]*>/g, ' ');
  const text = decodeEntities(`${title ? `${title}\n` : ''}${body}`);
  return text
    .split('\n')
    .map(collapse)
    .filter((l) => l.length >= 2);
}

/** Lines for any readable content type: HTML is stripped, JSON/plain text is only whitespace-normalised. */
export function contentToLines(text: string, contentType: string): string[] {
  const ct = contentType.toLowerCase();
  if (ct === '' || ct.includes('html')) return htmlToLines(text);
  return text
    .split(/\r?\n/)
    .map(collapse)
    .filter((l) => l.length >= 2);
}

/** Joins lines for storage, cutting at a line boundary so the cap never splits a line. */
export function joinLines(lines: readonly string[]): string {
  let out = '';
  for (const line of lines) {
    const next = out === '' ? line : `${out}\n${line}`;
    if (next.length > MAX_TEXT_CHARS) break;
    out = next;
  }
  return out;
}

export const splitStored = (text: string | null | undefined): string[] => (text ? text.split('\n') : []);

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface LineDiff {
  added: string[];
  removed: string[];
  addedCount: number;
  removedCount: number;
  truncated: boolean;
}

const clip = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

function minus(from: readonly string[], other: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const l of other) left.set(l, (left.get(l) ?? 0) + 1);
  const out: string[] = [];
  for (const l of from) {
    const n = left.get(l) ?? 0;
    if (n > 0) left.set(l, n - 1);
    else out.push(l);
  }
  return out;
}

export function diffLines(prev: readonly string[], next: readonly string[]): LineDiff {
  const added = minus(next, prev);
  const removed = minus(prev, next);
  return {
    added: added.slice(0, MAX_DIFF_LINES).map((l) => clip(l, MAX_LINE_CHARS)),
    removed: removed.slice(0, MAX_DIFF_LINES).map((l) => clip(l, MAX_LINE_CHARS)),
    addedCount: added.length,
    removedCount: removed.length,
    truncated: added.length > MAX_DIFF_LINES || removed.length > MAX_DIFF_LINES,
  };
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** One short, human-readable sentence plus up to two excerpts per side. Always within MAX_SUMMARY_CHARS. */
export function summarizeDiff(d: Pick<LineDiff, 'added' | 'removed' | 'addedCount' | 'removedCount'>): string {
  const parts = [`${plural(d.addedCount, 'line', 'lines')} added, ${plural(d.removedCount, 'line', 'lines')} removed.`];
  if (d.added.length) parts.push(`Added: ${d.added.slice(0, 2).map((l) => `"${clip(l, 120)}"`).join('; ')}.`);
  if (d.removed.length) parts.push(`Removed: ${d.removed.slice(0, 2).map((l) => `"${clip(l, 120)}"`).join('; ')}.`);
  return clip(parts.join(' '), MAX_SUMMARY_CHARS);
}
