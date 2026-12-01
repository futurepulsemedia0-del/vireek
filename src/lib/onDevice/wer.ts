// Word error rate for the on-device transcription spike. Pure, no dependencies.
// Limits (documented in docs/mobile/on-device-inference.md): digits vs number words
// ("45" vs "forty five") count as errors; no stemming; fa handles common Arabic/Persian
// letter variants and ZWNJ only.

export function normalizeForWer(text: string, lang?: string): string {
  let t = text.normalize('NFKC').toLowerCase().replace(/\u2019/g, "'");
  if (lang === 'fa') {
    t = t
      .replace(/\u064A/g, '\u06CC') // Arabic yeh -> Persian yeh
      .replace(/\u0643/g, '\u06A9') // Arabic kaf -> Persian keheh
      .replace(/\u0640/g, '') // tatweel
      .replace(/[\u064B-\u065F\u0670]/g, '') // harakat
      .replace(/\u200C/g, ' '); // ZWNJ is written inconsistently; treat as a space
  }
  return t.replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();
}

function words(text: string, lang?: string): string[] {
  const n = normalizeForWer(text, lang);
  return n === '' ? [] : n.split(' ');
}

function levenshtein(a: string[], b: string[]): number {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export interface WerResult {
  edits: number;
  refWords: number;
  /** edits / refWords. May exceed 1 when the hypothesis has many insertions. */
  wer: number;
}

export function wordErrorRate(reference: string, hypothesis: string, lang?: string): WerResult {
  const r = words(reference, lang);
  const h = words(hypothesis, lang);
  const edits = levenshtein(r, h);
  const wer = r.length === 0 ? (h.length === 0 ? 0 : 1) : edits / r.length;
  return { edits, refWords: r.length, wer };
}

/** Corpus-level WER (sum of edits / sum of reference words). Null when there are no reference words. */
export function corpusWer(results: readonly WerResult[]): number | null {
  const refs = results.reduce((n, r) => n + r.refWords, 0);
  if (refs === 0) return null;
  return results.reduce((n, r) => n + r.edits, 0) / refs;
}
