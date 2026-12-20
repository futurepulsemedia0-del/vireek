// supabase/functions/_shared/knowledge/text.ts
//
// Text helpers for the knowledge layer. Dependency-free.

/** Control characters and line/paragraph separators become spaces (no control-character regex needed). */
function stripControl(s: string): string {
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    out += c < 0x20 || c === 0x7f || c === 0x2028 || c === 0x2029 ? " " : ch;
  }
  return out;
}

/**
 * Normalises a fragment that is embedded inside an instruction the voice model
 * reads (a caller's question, an article title or summary): control characters
 * and newlines become spaces, double quotes and backticks become single quotes
 * so the fragment cannot close the quoted span it is placed in, whitespace is
 * collapsed, and the result is capped at `max` characters.
 */
export function oneLine(input: unknown, max: number): string {
  const s = typeof input === "string" ? input : "";
  const cleaned = stripControl(s)
    .replace(/["\u201c\u201d`]+/g, "'")
    .replace(/\s+/g, " ")
    .trim();
  const cut = cleaned.slice(0, Math.max(0, max));
  // Do not leave half of a surrogate pair at the cut.
  return cut.replace(/[\ud800-\udbff]$/, "");
}

/**
 * Customer-facing excerpt: collapses whitespace only (the author's wording is kept),
 * and when longer than `max` ends at the last sentence boundary, else the last space.
 */
export function excerptForCustomer(input: unknown, max: number): string {
  const s = (typeof input === "string" ? input : "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const head = s.slice(0, max);
  const sentenceEnd = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  if (sentenceEnd >= Math.floor(max * 0.5)) return head.slice(0, sentenceEnd + 1);
  const space = head.lastIndexOf(" ");
  return `${(space > 0 ? head.slice(0, space) : head).replace(/[\ud800-\udbff]$/, "")}\u2026`;
}
