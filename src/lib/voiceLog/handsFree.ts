// Hands-free (voice-first) job summary: reuses the pre-job brief items and the fitSpoken priority rules.
// Pure + typed. Differences from the on-screen brief: a shorter spoken budget, and the text is cut into short
// utterances so that pause / repeat / skip work on engines where speechSynthesis.pause() is unreliable.
import { fitSpoken } from '@/lib/voiceLog/preJobBrief';

/** Spoken length of the hands-free summary. [Owner decision] default 45 s; the on-screen brief stays at 60 s. */
export const HANDS_FREE_SECONDS = 45;
export const HANDS_FREE_MAX_WORDS = Math.floor((150 * HANDS_FREE_SECONDS) / 60);
/** Some engines cut off long utterances; keep each one short. */
export const MAX_CHUNK_CHARS = 200;

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Splits one line at sentence ends, then at spaces, so no chunk exceeds `max` characters. Never drops text. */
export function splitLine(line: string, max = MAX_CHUNK_CHARS): string[] {
  const text = oneLine(line);
  if (!text) return [];
  if (text.length <= max) return [text];
  const sentences = text.match(/[^.!?؟。]+[.!?؟。]*\s*/g) ?? [text];
  const out: string[] = [];
  for (const raw of sentences) {
    let s = raw.trim();
    while (s.length > max) {
      let cut = s.lastIndexOf(' ', max);
      if (cut < max / 2) cut = max; // no usable space: hard cut
      out.push(s.slice(0, cut).trim());
      s = s.slice(cut).trim();
    }
    if (s) out.push(s);
  }
  return out;
}

export interface SpokenLine { text: string; priority: number }

/** Lines (already translated) -> utterance chunks in priority order. Safety (priority 1) is always kept in full. */
export function buildHandsFreeChunks(lines: SpokenLine[], maxWords = HANDS_FREE_MAX_WORDS, maxChars = MAX_CHUNK_CHARS): string[] {
  return fitSpoken(lines, maxWords).flatMap((l) => splitLine(l, maxChars));
}

export type Cursor = { index: number; total: number };
/** Index to resume from after pause: pause keeps the current chunk so it is repeated, never skipped. */
export const clampIndex = (i: number, total: number): number => (total <= 0 ? 0 : Math.min(Math.max(0, Math.trunc(i)), total - 1));
export const nextIndex = (c: Cursor): number | null => (c.index + 1 < c.total ? c.index + 1 : null);
export const prevIndex = (c: Cursor): number => Math.max(0, c.index - 1);
/** Progress text input, 1-based and never above total. */
export const progress = (c: Cursor): { position: number; total: number } => ({ position: c.total === 0 ? 0 : clampIndex(c.index, c.total) + 1, total: c.total });
