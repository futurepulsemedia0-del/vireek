// supabase/functions/_shared/chat-widget-ai/rules.ts
//
// Deterministic keyword rules owned by the business ("what are your hours" -> fixed answer).
// No model call, no cost, no hallucination risk. Matching is token-aware and Unicode-normalised
// so Persian / Arabic keyboards and digit forms match each other.

import { LIMITS } from "./modes.ts";

export interface ChatRule {
  id: string;
  keywords: string[];
  answer: string;
}

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

/** Lower-case, fold Arabic/Persian variants, drop diacritics + punctuation, collapse spaces. */
export function normalizeText(input: string): string {
  let s = String(input ?? "").normalize("NFKC").toLowerCase();
  s = s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
  s = s.replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)));
  s = s.replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/ۀ|ة/g, "ه");
  s = s.replace(/[\u064b-\u065f\u0670\u0640]/g, ""); // harakat + tatweel
  s = s.replace(/[\u200c\u200d]/g, " "); // ZWNJ / ZWJ behave as spaces in Persian
  s = s.replace(/[^\p{L}\p{N}]+/gu, " ");
  return s.replace(/\s+/g, " ").trim();
}

export interface SanitizeRulesResult {
  rules: ChatRule[];
  errors: string[];
}

/** Validates untrusted rule JSON (from the DB or the dashboard). Never throws. */
export function sanitizeRules(input: unknown): SanitizeRulesResult {
  const errors: string[] = [];
  const rules: ChatRule[] = [];
  if (input == null) return { rules, errors };
  if (!Array.isArray(input)) return { rules, errors: ["Rules must be a list."] };
  if (input.length > LIMITS.rules) errors.push(`At most ${LIMITS.rules} rules.`);

  input.slice(0, LIMITS.rules).forEach((raw, i) => {
    const n = i + 1;
    if (!raw || typeof raw !== "object") {
      errors.push(`Rule ${n}: invalid.`);
      return;
    }
    const r = raw as Record<string, unknown>;
    const answer = typeof r.answer === "string" ? r.answer.trim() : "";
    const kwRaw = Array.isArray(r.keywords) ? r.keywords : [];
    const keywords: string[] = [];
    for (const k of kwRaw.slice(0, LIMITS.keywordsPerRule)) {
      if (typeof k !== "string") continue;
      const t = k.trim();
      if (!t) continue;
      if (t.length > LIMITS.keywordLength) {
        errors.push(`Rule ${n}: keyword too long.`);
        continue;
      }
      if (normalizeText(t).length < 2) {
        errors.push(`Rule ${n}: keyword "${t.slice(0, 20)}" is too short.`);
        continue;
      }
      if (!keywords.includes(t)) keywords.push(t);
    }
    if (keywords.length === 0) errors.push(`Rule ${n}: add at least one keyword.`);
    if (!answer) errors.push(`Rule ${n}: add an answer.`);
    if (answer.length > LIMITS.ruleAnswer) errors.push(`Rule ${n}: answer is over ${LIMITS.ruleAnswer} characters.`);
    if (keywords.length && answer && answer.length <= LIMITS.ruleAnswer) {
      const id = typeof r.id === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(r.id) ? r.id : `r${n}`;
      rules.push({ id, keywords, answer });
    }
  });
  return { rules, errors };
}

function keywordHits(paddedMessage: string, message: string, keyword: string): boolean {
  const kw = normalizeText(keyword);
  if (!kw) return false;
  if (CJK.test(kw)) return message.includes(kw); // no spaces between words in CJK
  return paddedMessage.includes(` ${kw} `);
}

/**
 * Best matching rule, or null. When several rules match, the one with the longest matched
 * keyword wins (most specific); ties go to the earlier rule.
 */
export function matchRule(message: string, rules: readonly ChatRule[]): ChatRule | null {
  const msg = normalizeText(message);
  if (!msg || rules.length === 0) return null;
  const padded = ` ${msg} `;
  let best: { rule: ChatRule; len: number } | null = null;
  for (const rule of rules) {
    for (const k of rule.keywords) {
      if (!keywordHits(padded, msg, k)) continue;
      const len = normalizeText(k).length;
      if (!best || len > best.len) best = { rule, len };
    }
  }
  return best ? best.rule : null;
}
