// Offline safety-triage BASELINE for the on-device spike.
//
// What it is: a deterministic keyword check that works with no network and no model, so the
// spike has a floor to compare any on-device model against. Hazard words are intentionally
// broad: over-flagging is the safe failure mode, missing a gas smell is not.
//
// What it is not: a production safety feature, a translation of the server-side extraction
// (supabase/functions/_shared/voice-log/extract.ts), or evidence of accuracy on real audio.
// Known limits: ignores negation ("no gas smell" is flagged); English and Spanish only.
// TODO(owner): Persian (fa) and German (de) lists need native-speaker review before any use.

export const SAFETY_TRIAGE_LANGS = ['en', 'es'] as const;
export type SafetyTriageLang = (typeof SAFETY_TRIAGE_LANGS)[number];

// Matched against lower-cased text with diacritics stripped.
const PATTERNS: Record<SafetyTriageLang, RegExp[]> = {
  en: [
    /\bsmell(?:s|ed|ing)?\s+(?:of\s+)?gas\b/,
    /\bgas\s+(?:leak|smell|odor|odour)\b/,
    /\bcarbon\s+monoxide\b/,
    /\bsmoke\b/,
    /\bspark(?:s|ing)\b/,
    /\bburning\s+smell\b/,
    /\bexposed\s+wir(?:e|es|ing)\b/,
  ],
  es: [
    /\bhuele\s+a\s+gas\b/,
    /\b(?:olor|fuga)\s+(?:a|de)\s+gas\b/,
    /\bmonoxido\s+de\s+carbono\b/,
    /\bhumo\b/,
    /\bchispas?\b/,
    /\bolor\s+a\s+quemado\b/,
  ],
};

export interface SafetyTriage {
  covered: boolean; // false when the language has no list: the result is then "unknown", not "safe"
  hazard: boolean;
  matched: string[];
}

function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function detectSafetyHazard(text: string, lang: string): SafetyTriage {
  const list = (PATTERNS as Record<string, RegExp[] | undefined>)[lang];
  if (!list) return { covered: false, hazard: false, matched: [] };
  const t = fold(text);
  const matched = list.filter((re) => re.test(t)).map((re) => re.source);
  return { covered: true, hazard: matched.length > 0, matched };
}
