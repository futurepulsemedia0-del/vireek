// supabase/functions/_shared/dlp/scanner.ts
//
// Vireek DLP: outbound-content scanner. Pure and deterministic: NO I/O, NO Deno or DOM APIs (its only import is the
// pure policy model), so the same code runs in edge functions (Deno) and unit tests. It uses regex lookbehind, so do
// not import it from browser code: the settings page imports ./policy.ts instead.
//
//   scanText      -> findings (type, category, offsets). A finding never carries the matched value.
//   applyPolicy   -> allow | masked | blocked for one string on one surface
//   applyToRows   -> same for export rows (cells), reporting column + row, never values
//   applyToJson   -> same for report payloads (walks strings, also catches secret-looking KEYS)
//   createStreamFilter -> same for streamed AI text, holding back a tail so a match split across chunks is still caught
//
// Detection is deliberately validated, not just pattern-shaped, because false positives destroy trust in a filter:
//   cards: Luhn + issuer prefix + length;  SSN: area/group/serial rules;  IBAN: mod-97;  CA SIN: Luhn;
//   secrets: provider-specific prefixes first; generic "key = value" only with entropy and placeholder checks.

import {
  AI_MASK_TOKEN,
  DEFAULT_POLICY,
  DLP_ACTIONS,
  DLP_CATEGORIES,
  DLP_SURFACES,
  RANK,
  TYPE_CATEGORY,
  isRecord,
  normalizePolicy,
  type DlpAction,
  type DlpCategory,
  type DlpOutcome,
  type DlpPolicy,
  type DlpResult,
  type DlpSummary,
  type DlpSurface,
  type DlpType,
  type Finding,
  type MaskStyle,
  type RowsResult,
} from './policy.ts';

export {
  DEFAULT_POLICY, DLP_ACTIONS, DLP_CATEGORIES, DLP_SURFACES, TYPE_CATEGORY, normalizePolicy,
  type DlpAction, type DlpCategory, type DlpOutcome, type DlpPolicy, type DlpResult, type DlpSummary, type DlpSurface, type DlpType,
  type Finding, type MaskStyle, type RowsResult,
};

// ============================================================
// HELPERS
// ============================================================


function luhn(digits: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

/** Shannon entropy in bits per character. */
export function entropy(s: string): number {
  if (!s) return 0;
  const freq = new Map<string, number>();
  for (const ch of s) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let h = 0;
  for (const n of freq.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h;
}

function contextBefore(text: string, index: number, span = 48): string {
  return text.slice(Math.max(0, index - span), index).toLowerCase();
}

// ============================================================
// DETECTORS: IDs
// ============================================================

/** A chain of digit groups joined by single spaces or dashes: "4111 1111 1111 1111 123". */
const DIGIT_CHAIN_RE = /(?<![0-9])\d+(?:[ -]\d+)*(?![0-9])/g;

function cardIssuerOk(d: string): boolean {
  const n = d.length;
  const p2 = Number(d.slice(0, 2));
  const p3 = Number(d.slice(0, 3));
  const p4 = Number(d.slice(0, 4));
  if (d[0] === '4') return n === 13 || n === 16 || n === 19; // Visa
  if ((p2 >= 51 && p2 <= 55) || (p4 >= 2221 && p4 <= 2720)) return n === 16; // Mastercard
  if (p2 === 34 || p2 === 37) return n === 15; // Amex
  if (p4 === 6011 || p2 === 65 || (p3 >= 644 && p3 <= 649)) return n >= 16 && n <= 19; // Discover
  if (p4 >= 3528 && p4 <= 3589) return n >= 16 && n <= 19; // JCB
  if ((p3 >= 300 && p3 <= 305) || p2 === 36 || p2 === 38 || p2 === 39) return n >= 14 && n <= 19; // Diners
  if (p2 === 62) return n >= 16 && n <= 19; // UnionPay
  return false;
}

/**
 * Cards are found inside "chains" of digit groups, trying every run of whole groups (so "4111 1111 1111 1111 123"
 * still yields the card, and two numbers written back to back are both seen). A bare digit run is never split:
 * a 20-digit identifier stays an identifier.
 */
function findCards(text: string, out: Finding[]): void {
  DIGIT_CHAIN_RE.lastIndex = 0;
  for (let m = DIGIT_CHAIN_RE.exec(text); m; m = DIGIT_CHAIN_RE.exec(text)) {
    const chain = m[0];
    if (chain.length < 13) continue;
    const groups: Array<{ start: number; end: number; digits: string; sepAfter: string }> = [];
    const gre = /\d+/g;
    for (let g = gre.exec(chain); g; g = gre.exec(chain)) {
      groups.push({ start: g.index, end: g.index + g[0].length, digits: g[0], sepAfter: chain[g.index + g[0].length] ?? '' });
    }
    let a = 0;
    while (a < groups.length) {
      let best = -1;
      let digits = '';
      for (let b = a; b < groups.length; b++) {
        digits += groups[b].digits;
        if (digits.length > 19) break;
        if (digits.length < 13) continue;
        const seps = new Set(groups.slice(a, b).map((x) => x.sepAfter));
        if (seps.size > 1) continue; // mixed separator styles are not how cards are written
        if (/^(\d)\1+$/.test(digits)) continue;
        if (cardIssuerOk(digits) && luhn(digits)) best = b;
      }
      if (best === -1) {
        a++;
        continue;
      }
      out.push({ type: 'card', category: 'card', start: m.index + groups[a].start, end: m.index + groups[best].end });
      a = best + 1;
    }
  }
}

const SSN_RE = /(?<![0-9A-Za-z-])(\d{3})([- ])(\d{2})\2(\d{4})(?![0-9A-Za-z-])/g;
const SSN_PLAIN_RE = /(?<![0-9A-Za-z])\d{9}(?![0-9A-Za-z])/g;
const SSN_CONTEXT = /(ssn|social\s*security|soc\.?\s*sec|tax\s*id|taxpayer|itin)\W{0,12}(?:number|no\.?|#|id)?\W{0,6}$/i;

function ssnShapeOk(area: string, group: string, serial: string): 'ssn' | 'itin' | null {
  if (area === '000' || area === '666') return null;
  if (group === '00' || serial === '0000') return null;
  if (area[0] === '9') {
    const g = Number(group);
    // ITIN: 9xx-(50-65|70-88|90-92|94-99)-xxxx
    return (g >= 50 && g <= 65) || (g >= 70 && g <= 88) || (g >= 90 && g <= 92) || (g >= 94 && g <= 99) ? 'itin' : null;
  }
  return 'ssn';
}

function findSsn(text: string, out: Finding[]): void {
  SSN_RE.lastIndex = 0;
  for (let m = SSN_RE.exec(text); m; m = SSN_RE.exec(text)) {
    const type = ssnShapeOk(m[1], m[3], m[4]);
    if (type) out.push({ type, category: 'ssn', start: m.index, end: m.index + m[0].length });
  }
  // Nine bare digits are far too common (order numbers, zip+4 without dash, phone fragments): only with a nearby label.
  SSN_PLAIN_RE.lastIndex = 0;
  for (let m = SSN_PLAIN_RE.exec(text); m; m = SSN_PLAIN_RE.exec(text)) {
    if (!SSN_CONTEXT.test(text.slice(Math.max(0, m.index - 40), m.index))) continue;
    const type = ssnShapeOk(m[0].slice(0, 3), m[0].slice(3, 5), m[0].slice(5));
    if (type) out.push({ type, category: 'ssn', start: m.index, end: m.index + m[0].length });
  }
}

const IBAN_RE = /(?<![A-Za-z0-9])[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?(?![A-Za-z0-9])/g;
const IBAN_LEN: Record<string, number> = { DE: 22, GB: 22, FR: 27, ES: 24, IT: 27, NL: 18, BE: 16, CH: 21, AT: 20, IE: 22, PT: 25, SE: 24, DK: 18, NO: 15, FI: 18, PL: 28, LU: 20, CZ: 24, GR: 27, HU: 28 };

function ibanValid(compact: string): boolean {
  const len = IBAN_LEN[compact.slice(0, 2)];
  if (!len || compact.length !== len) return false;
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let rem = 0;
  for (const ch of rearranged) {
    const v = ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) rem = (rem * 10 + (d.charCodeAt(0) - 48)) % 97;
  }
  return rem === 1;
}

function findIban(text: string, out: Finding[]): void {
  IBAN_RE.lastIndex = 0;
  for (let m = IBAN_RE.exec(text); m; m = IBAN_RE.exec(text)) {
    if (ibanValid(m[0].replace(/ /g, ''))) out.push({ type: 'iban', category: 'id', start: m.index, end: m.index + m[0].length });
  }
}

const SIN_RE = /(?<![0-9-])\d{3}([- ])\d{3}\1\d{3}(?![0-9-])/g;

function findCaSin(text: string, out: Finding[]): void {
  SIN_RE.lastIndex = 0;
  for (let m = SIN_RE.exec(text); m; m = SIN_RE.exec(text)) {
    const d = m[0].replace(/\D/g, '');
    if (!luhn(d)) continue;
    if (!/sin|social\s*insurance|insurance\s*number/i.test(contextBefore(text, m.index, 40))) continue; // 3-3-3 digits is too generic without a label
    out.push({ type: 'ca_sin', category: 'id', start: m.index, end: m.index + m[0].length });
  }
}

const NINO_RE = /(?<![A-Za-z0-9])[A-CEGHJ-PR-TW-Z][A-CEGHJ-NPR-TW-Z] ?\d{2} ?\d{2} ?\d{2} ?[A-D](?![A-Za-z0-9])/g;
const NINO_BAD_PREFIX = new Set(['BG', 'GB', 'NK', 'KN', 'TN', 'NT', 'ZZ']);

function findNino(text: string, out: Finding[]): void {
  NINO_RE.lastIndex = 0;
  for (let m = NINO_RE.exec(text); m; m = NINO_RE.exec(text)) {
    if (NINO_BAD_PREFIX.has(m[0].slice(0, 2))) continue;
    out.push({ type: 'uk_nino', category: 'id', start: m.index, end: m.index + m[0].length });
  }
}

// ============================================================
// DETECTORS: secrets
// ============================================================

interface SecretRule {
  type: DlpType;
  re: RegExp;
  /** extra validation on the matched text */
  ok?: (m: string) => boolean;
}

const PLACEHOLDER = /^(x+|\*+|\.+|0+|1+|a+|your[_-]?.*|example.*|sample.*|test.*|dummy.*|placeholder.*|changeme|change[_-]?me|redacted|\[redacted\]|<.*>|\{\{.*\}\}|\$\{.*\}|%.*%|null|none|undefined|secret|password|token|api[_-]?key)$/i;

const SECRET_RULES: SecretRule[] = [
  { type: 'aws_access_key', re: /(?<![A-Za-z0-9])(?:AKIA|ASIA|ABIA|ACCA)[A-Z2-7]{16}(?![A-Za-z0-9])/g, ok: (m) => !/EXAMPLE/.test(m) },
  { type: 'github_token', re: /(?<![A-Za-z0-9_])(?:gh[pousr]_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{50,255})(?![A-Za-z0-9_])/g },
  { type: 'stripe_secret', re: /(?<![A-Za-z0-9_])(?:sk|rk)_live_[A-Za-z0-9]{16,99}(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])whsec_[A-Za-z0-9]{24,99}(?![A-Za-z0-9_])/g },
  { type: 'slack_token', re: /(?<![A-Za-z0-9-])xox[abprs]-[A-Za-z0-9-]{10,200}(?![A-Za-z0-9-])/g },
  { type: 'google_api_key', re: /(?<![A-Za-z0-9_-])AIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9_-])/g },
  { type: 'ai_api_key', re: /(?<![A-Za-z0-9_-])sk-(?:ant-|proj-|svcacct-)?[A-Za-z0-9_-]{32,200}(?![A-Za-z0-9_-])/g, ok: (m) => entropy(m) > 3.5 },
  { type: 'sendgrid_key', re: /(?<![A-Za-z0-9_.-])SG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g },
  { type: 'twilio_key', re: /(?<![A-Za-z0-9])SK[0-9a-f]{32}(?![A-Za-z0-9])/g },
  { type: 'db_url_password', re: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqps?):\/\/[^\s:@/]+:([^\s@/]{3,})@[^\s/]+/g, ok: (m) => !PLACEHOLDER.test(m.replace(/^[a-z+]+:\/\/[^:]+:/, '').replace(/@.*$/, '')) },
];

const PRIVATE_KEY_RE = /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----|$)/g;
const JWT_RE = /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{10,}(?![A-Za-z0-9_-])/g;
const GENERIC_RE = /\b([A-Za-z0-9_.-]{0,32}(?:api[_-]?key|apikey|secret|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key|passwd|password|pwd)[A-Za-z0-9_.-]{0,16})["']?\s*(?:[:=]|=>)\s*["']?([A-Za-z0-9_\-/+=.!@#$%^&*]{8,200})["']?/gi;

function b64urlJson(part: string): unknown {
  try {
    const pad = part.length % 4 === 0 ? '' : '='.repeat(4 - (part.length % 4));
    const s = part.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const bin = typeof atob === 'function' ? atob(s) : '';
    return JSON.parse(bin);
  } catch {
    return null;
  }
}

function findSecrets(text: string, out: Finding[]): void {
  for (const rule of SECRET_RULES) {
    rule.re.lastIndex = 0;
    for (let m = rule.re.exec(text); m; m = rule.re.exec(text)) {
      if (rule.ok && !rule.ok(m[0])) continue;
      out.push({ type: rule.type, category: 'secret', start: m.index, end: m.index + m[0].length });
    }
  }
  PRIVATE_KEY_RE.lastIndex = 0;
  for (let m = PRIVATE_KEY_RE.exec(text); m; m = PRIVATE_KEY_RE.exec(text)) {
    out.push({ type: 'private_key', category: 'secret', start: m.index, end: m.index + m[0].length });
  }
  JWT_RE.lastIndex = 0;
  for (let m = JWT_RE.exec(text); m; m = JWT_RE.exec(text)) {
    const header = b64urlJson(m[0].split('.')[0]);
    if (isRecord(header) && typeof header.alg === 'string') out.push({ type: 'jwt', category: 'secret', start: m.index, end: m.index + m[0].length });
  }
  GENERIC_RE.lastIndex = 0;
  for (let m = GENERIC_RE.exec(text); m; m = GENERIC_RE.exec(text)) {
    const value = m[2];
    if (PLACEHOLDER.test(value)) continue;
    if (/^[a-z]+$/i.test(value) && value.length < 16) continue; // plain words like "required"
    if (/^\d+$/.test(value)) continue; // pure numbers are ids/counts, not secrets
    if (entropy(value) < 3.0) continue;
    const start = m.index + m[0].lastIndexOf(value);
    out.push({ type: 'generic_secret', category: 'secret', start, end: start + value.length });
  }
}

// ============================================================
// SCAN
// ============================================================

/** Drops findings that sit inside a bigger finding, and sorts by position. */
function dedupe(findings: Finding[]): Finding[] {
  const sorted = [...findings].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Finding[] = [];
  for (const f of sorted) {
    const last = out[out.length - 1];
    if (last && f.start < last.end) {
      if (f.end > last.end && f.category === 'secret' && last.category !== 'secret') {
        out[out.length - 1] = f; // a secret that overlaps an ID-looking run wins
      }
      continue;
    }
    out.push(f);
  }
  return out;
}

const MAX_SCAN_CHARS = 2_000_000;

export function scanText(text: string, categories: readonly DlpCategory[] = DLP_CATEGORIES): Finding[] {
  if (!text || typeof text !== 'string') return [];
  const t = text.length > MAX_SCAN_CHARS ? text.slice(0, MAX_SCAN_CHARS) : text;
  const found: Finding[] = [];
  const want = new Set(categories);
  if (want.has('card')) findCards(t, found);
  if (want.has('ssn')) findSsn(t, found);
  if (want.has('id')) {
    findIban(t, found);
    findCaSin(t, found);
    findNino(t, found);
  }
  if (want.has('secret')) findSecrets(t, found);
  return dedupe(found);
}

// ============================================================
// MASKING
// ============================================================

export const AI_MASK = AI_MASK_TOKEN;

function maskKeepLast4(matched: string): string {
  const alnum = matched.replace(/[^A-Za-z0-9]/g, '');
  if (alnum.length <= 4) return '*'.repeat(matched.length);
  const keep = alnum.slice(-4);
  let seen = 0;
  const total = alnum.length;
  let out = '';
  for (const ch of matched) {
    if (/[A-Za-z0-9]/.test(ch)) {
      seen++;
      out += seen > total - 4 ? ch : '*';
    } else out += ch;
  }
  return out.length ? out : keep;
}

export function maskValue(type: DlpType, matched: string, surface: DlpSurface, style: MaskStyle): string {
  if (surface === 'ai') return AI_MASK;
  if (TYPE_CATEGORY[type] === 'secret') return `[REDACTED ${type.replace(/_/g, ' ')}]`;
  return style === 'full' ? '*'.repeat(Math.min(matched.length, 24)) : maskKeepLast4(matched);
}

export function summarize(findings: readonly Finding[]): DlpSummary {
  const byType: Partial<Record<DlpType, number>> = {};
  for (const f of findings) byType[f.type] = (byType[f.type] ?? 0) + 1;
  return { byType, total: findings.length };
}

function strictest(policy: DlpPolicy, surface: DlpSurface, findings: readonly Finding[]): DlpAction {
  let best: DlpAction = 'off';
  for (const f of findings) {
    const a = policy.actions[surface][f.category];
    if (RANK[a] > RANK[best]) best = a;
  }
  return best;
}

/** Findings the policy cares about on this surface (categories set to 'off' are dropped). */
function relevant(policy: DlpPolicy, surface: DlpSurface, findings: readonly Finding[]): Finding[] {
  return findings.filter((f) => policy.actions[surface][f.category] !== 'off');
}

function activeCategories(policy: DlpPolicy, surface: DlpSurface): DlpCategory[] {
  return DLP_CATEGORIES.filter((c) => policy.actions[surface][c] !== 'off');
}

function redact(text: string, findings: readonly Finding[], policy: DlpPolicy, surface: DlpSurface): string {
  let out = '';
  let pos = 0;
  for (const f of findings) {
    if (policy.actions[surface][f.category] !== 'mask' && policy.actions[surface][f.category] !== 'block') continue;
    out += text.slice(pos, f.start) + maskValue(f.type, text.slice(f.start, f.end), surface, policy.maskStyle[surface]);
    pos = f.end;
  }
  return out + text.slice(pos);
}

// ============================================================
// APPLY: text
// ============================================================

export function applyPolicy(text: string, policyIn: DlpPolicy | null | undefined, surface: DlpSurface): DlpResult<string> {
  const policy = policyIn ?? DEFAULT_POLICY;
  if (!policy.enabled || typeof text !== 'string' || !text) return { value: text, outcome: 'allow', summary: { byType: {}, total: 0 } };
  const findings = relevant(policy, surface, scanText(text, activeCategories(policy, surface)));
  if (!findings.length) return { value: text, outcome: 'allow', summary: { byType: {}, total: 0 } };
  const action = strictest(policy, surface, findings);
  const summary = summarize(findings);
  if (action === 'block') return { value: text, outcome: 'blocked', summary };
  if (action === 'mask') return { value: redact(text, findings, policy, surface), outcome: 'masked', summary };
  return { value: text, outcome: 'allow', summary }; // audit: let it through, but the summary is reported
}

// ============================================================
// APPLY: export rows
// ============================================================

const MAX_LOCATIONS = 50;

export function applyToRows(rows: readonly Record<string, unknown>[], policyIn: DlpPolicy | null | undefined, surface: DlpSurface = 'export'): RowsResult {
  const policy = policyIn ?? DEFAULT_POLICY;
  const empty: RowsResult = { value: rows as Record<string, unknown>[], outcome: 'allow', summary: { byType: {}, total: 0 }, locations: [] };
  if (!policy.enabled || !rows.length) return empty;
  const exempt = new Set(policy.exemptColumns.map((c) => c.toLowerCase()));
  const cats = activeCategories(policy, surface);
  if (!cats.length) return empty;

  const all: Finding[] = [];
  const locations: RowsResult['locations'] = [];
  let action = 'off' as DlpAction; // mutated inside closures; keep the wide type
  const out: Record<string, unknown>[] = [];

  rows.forEach((row, rowIdx) => {
    let copy: Record<string, unknown> | null = null;
    for (const [col, v] of Object.entries(row)) {
      if (typeof v !== 'string' || !v || exempt.has(col.toLowerCase())) continue;
      const findings = relevant(policy, surface, scanText(v, cats));
      if (!findings.length) continue;
      all.push(...findings);
      for (const f of findings) if (locations.length < MAX_LOCATIONS) locations.push({ row: rowIdx, column: col, type: f.type });
      const a = strictest(policy, surface, findings);
      if (RANK[a] > RANK[action]) action = a;
      if (a === 'mask') {
        copy ??= { ...row };
        copy[col] = redact(v, findings, policy, surface);
      }
    }
    out.push(copy ?? row);
  });

  const summary = summarize(all);
  if (!all.length) return empty;
  if (action === 'block') return { value: rows as Record<string, unknown>[], outcome: 'blocked', summary, locations };
  if (action === 'mask') return { value: out, outcome: 'masked', summary, locations };
  return { value: rows as Record<string, unknown>[], outcome: 'allow', summary, locations };
}

// ============================================================
// APPLY: JSON (report payloads)
// ============================================================

const SECRET_KEY_RE = /^(?:.*[_-])?(?:password|passwd|pwd|secret|client[_-]?secret|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|refresh[_-]?token|private[_-]?key|token)$/i;
const MAX_DEPTH = 12;

/** A value under a key like "password" or "api_key": strong signal, but plain words, numbers and placeholders are not secrets. */
function keyedValueLooksSecret(v: string): boolean {
  if (v.length < 6 || PLACEHOLDER.test(v)) return false;
  if (/^[a-z]+$/i.test(v) && v.length < 16) return false;
  if (/^\d+$/.test(v)) return false;
  return true;
}

export function applyToJson(input: unknown, policyIn: DlpPolicy | null | undefined, surface: DlpSurface = 'report'): DlpResult<unknown> {
  const policy = policyIn ?? DEFAULT_POLICY;
  if (!policy.enabled) return { value: input, outcome: 'allow', summary: { byType: {}, total: 0 } };
  const all: Finding[] = [];
  let action = 'off' as DlpAction; // mutated inside closures; keep the wide type
  const secretAction = policy.actions[surface].secret;

  const walk = (v: unknown, depth: number): unknown => {
    if (depth > MAX_DEPTH) return v;
    if (typeof v === 'string') {
      if (!v) return v;
      const found = relevant(policy, surface, scanText(v, activeCategories(policy, surface)));
      if (!found.length) return v;
      all.push(...found);
      const a = strictest(policy, surface, found);
      if (RANK[a] > RANK[action]) action = a;
      return a === 'mask' ? redact(v, found, policy, surface) : v;
    }
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
    if (isRecord(v)) {
      const o: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v)) {
        if (secretAction !== 'off' && typeof val === 'string' && SECRET_KEY_RE.test(k) && keyedValueLooksSecret(val)) {
          all.push({ type: 'generic_secret', category: 'secret', start: 0, end: val.length });
          if (RANK[secretAction] > RANK[action]) action = secretAction;
          o[k] = secretAction === 'mask' || secretAction === 'block' ? maskValue('generic_secret', val, surface, policy.maskStyle[surface]) : val;
        } else o[k] = walk(val, depth + 1);
      }
      return o;
    }
    return v;
  };

  const walked = walk(input, 0);
  const summary = summarize(all);
  if (!all.length) return { value: input, outcome: 'allow', summary };
  if (action === 'block') return { value: input, outcome: 'blocked', summary };
  if (action === 'mask') return { value: walked, outcome: 'masked', summary };
  return { value: input, outcome: 'allow', summary };
}

// ============================================================
// STREAMING (AI)
// ============================================================

/** Longest thing we ever need to see whole before deciding: a spaced card/IBAN, a JWT segment run, a key. */
const HOLD_BACK_CHARS = 96;
const MAX_UNBROKEN_RUN = 4096;

export interface StreamFilter {
  /** Feed a chunk. Returns text that is safe to forward now (possibly ''), and whether to abort the stream (block mode). */
  push(delta: string): { forward: string; abort: boolean };
  /** End of stream: returns the held-back remainder, scanned and masked. */
  flush(): { forward: string; abort: boolean };
  summary(): DlpSummary;
  outcome(): DlpOutcome;
}

/**
 * Holds back the last HOLD_BACK_CHARS characters (and any open PRIVATE KEY block) so a value split across chunk
 * boundaries is still seen whole. Text already forwarded is never retracted, which is exactly why the tail is held.
 */
export function createStreamFilter(policyIn: DlpPolicy | null | undefined, surface: DlpSurface = 'ai'): StreamFilter {
  const policy = policyIn ?? DEFAULT_POLICY;
  let buf = '';
  let blocked = false;
  let masked = false;
  const counts: Partial<Record<DlpType, number>> = {};
  let total = 0;
  const cats = activeCategories(policy, surface);
  const off = !policy.enabled || cats.length === 0;

  const tally = (fs: readonly Finding[]) => {
    for (const f of fs) {
      counts[f.type] = (counts[f.type] ?? 0) + 1;
      total++;
    }
  };

  const emit = (upTo: number): { forward: string; abort: boolean } => {
    const found = relevant(policy, surface, scanText(buf.slice(0, upTo), cats));
    const head = buf.slice(0, upTo);
    buf = buf.slice(upTo);
    if (!found.length) return { forward: head, abort: false };
    tally(found);
    const a = strictest(policy, surface, found);
    if (a === 'block') {
      blocked = true;
      buf = '';
      return { forward: '', abort: true };
    }
    if (a === 'mask') {
      masked = true;
      return { forward: redact(head, found, policy, surface), abort: false };
    }
    return { forward: head, abort: false };
  };

  return {
    push(delta: string) {
      if (blocked) return { forward: '', abort: true };
      if (off) return { forward: delta, abort: false };
      buf += delta;
      let safe = buf.length - HOLD_BACK_CHARS;
      const open = buf.search(/-----BEGIN [A-Z ]*PRIVATE KEY/);
      if (open !== -1) safe = Math.min(safe, open);
      // A token that is still arriving (a JWT, a long key) must not leave in pieces: hold the whole trailing run
      // that has no whitespace yet. Bounded, so one endless unbroken string cannot stall the stream forever.
      const lastWs = Math.max(buf.lastIndexOf(' '), buf.lastIndexOf('\n'), buf.lastIndexOf('\t'));
      const runStart = lastWs + 1;
      if (buf.length - runStart <= MAX_UNBROKEN_RUN) safe = Math.min(safe, runStart);
      // Never cut through a finding that is already complete.
      for (const f of scanText(buf, cats)) if (f.start < safe && f.end > safe) safe = f.start;
      return safe > 0 ? emit(safe) : { forward: '', abort: false };
    },
    flush() {
      if (blocked) return { forward: '', abort: true };
      if (off) return { forward: '', abort: false };
      const r = emit(buf.length);
      return r;
    },
    summary: () => ({ byType: { ...counts }, total }),
    outcome: () => (blocked ? 'blocked' : masked ? 'masked' : 'allow'),
  };
}
