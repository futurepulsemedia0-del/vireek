// scripts/claims-gate/src-terms.mjs
//
// Detector for the SOURCE-CODE claims gate (`npm run claims:src`). Pure functions, no file-system access, no dependencies.
//
// Finds compliance / uptime / security wording in the VISITOR-FACING text of a .ts/.tsx file: string literals, template
// text and JSX text. Identifiers, property names and comments are never matched (a comment can only carry the
// `claim-ok:` marker). It is a conservative net, not a judge: it asks "where is this wording, and does something vouch
// for it?". It cannot tell whether the claim is true. See docs/compliance/claims-gate.md ("Source-code gate").
//
// Companion gates (different question each, all must stay green):
//   claims:check  src/lib/trust/claims.ts   → may this wording be stated as FACT right now (status === 'verified')?
//   claims:gate   numeric/comparative copy  → does this figure have dated evidence?
//   claims:src    this file                 → does EVERY compliance/uptime/security term in src/** have an owner-checked
//                                             register entry or an explicit `claim-ok` reason?

/** id → { category, re }. Acronyms are case-sensitive on purpose: `hipaa` as an enum value is data, `HIPAA` is copy. */
export const TERMS = [
  // ---- certifications and attestations ----------------------------------------------------------------------
  { id: 'cert.soc', category: 'certification', re: /\bSOC[\s-]?[123]\b(?:\s?Type\s?(?:I{1,2}|1|2)\b)?/g },
  { id: 'cert.iso', category: 'certification', re: /\bISO(?:\/IEC)?[\s-]?(?:27001|27017|27018|27701|9001)\b/g },
  { id: 'cert.hitrust', category: 'certification', re: /\b(?:HITRUST|FedRAMP|StateRAMP|CSA\s+STAR)\b/g },
  { id: 'cert.certified', category: 'certification', re: /\bcertified\b/gi },
  { id: 'cert.audited', category: 'certification', re: /\b(?:independently|third[\s-]+party|externally)[\s-]+audited\b/gi },
  // ---- regulatory compliance --------------------------------------------------------------------------------
  { id: 'reg.hipaa', category: 'compliance', re: /\bHIPAA\b/g },
  { id: 'reg.pci', category: 'compliance', re: /\bPCI(?:[\s-]?DSS)?\b/g },
  { id: 'reg.compliant', category: 'compliance', re: /\b(?:fully[\s-]+|100%[\s-]+)?compliant\b/gi },
  // ---- uptime and availability ------------------------------------------------------------------------------
  { id: 'uptime.nines', category: 'uptime', re: /(?<![\w.\[/-])99(?:\.\d{1,3})?\s?%|(?<![\w.\[/-])100\s?%\s*(?:uptime|availability|available)\b/gi },
  { id: 'uptime.word', category: 'uptime', re: /\buptime\b/gi },
  { id: 'uptime.sla', category: 'uptime', re: /\bSLA[\s-]+backed\b|\bbacked\s+by\s+(?:an?\s+)?SLA\b|\bguaranteed\s+(?:uptime|SLA)\b/gi },
  // ---- security assertions ----------------------------------------------------------------------------------
  { id: 'sec.pentest', category: 'security', re: /\bpen(?:etration)?[\s-]?test(?:s|ed|ing)?\b/gi },
  { id: 'sec.e2ee', category: 'security', re: /\bend[\s-]+to[\s-]+end[\s-]+encrypt(?:ed|ion)\b|\bencrypted\s+end[\s-]+to[\s-]+end\b|\bE2EE\b/gi },
  { id: 'sec.grade', category: 'security', re: /\b(?:bank|military|enterprise)[\s-]+grade\b/gi },
  { id: 'sec.cipher', category: 'security', re: /\bAES[\s-]?256\b/g },
  { id: 'sec.absolute', category: 'security', re: /\b100%\s+secure\b|\bunhackable\b|\bnever\s+(?:been\s+)?(?:breached|hacked)\b/gi },
];

export const TERM_IDS = TERMS.map((t) => t.id);

/** Same normalisation the register matcher uses, so tokens and register phrases compare equal. */
const ENTITIES = { '&nbsp;': ' ', '&amp;': '&', '&mdash;': '-', '&ndash;': '-', '&rsquo;': "'", '&lsquo;': "'", '&ldquo;': '"', '&rdquo;': '"', '&#39;': "'", '&quot;': '"' };
export function normalizeText(s) {
  return String(s)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, (e) => ENTITIES[e.toLowerCase()] ?? ' ')
    .replace(/\\u2019|\\u2018|[’‘]/g, "'")
    .replace(/\\u00d7|×/g, 'x')
    .replace(/\\[nrt"'`]/g, ' ')
    .replace(/[*_`~>#|]+/g, (m) => (m === '#' ? m : ' '))
    .replace(/(\d)\s+(%|percent\b)/gi, '$1$2')
    .replace(/(\d)\s+x\b/gi, '$1x')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// ---------------------------------------------------------------------------------------------------------------
// Lexer: splits a TS/TSX file into string/template segments, comments, and "code only" text (for JSX text).
// ---------------------------------------------------------------------------------------------------------------

const REGEX_PREV = new Set(['(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^']);

/**
 * @returns {{ segments: {text: string, line: number, kind: string}[],
 *             comments: {text: string, startLine: number, endLine: number, standalone: boolean}[],
 *             codeOnly: string }}
 * Heuristic, not a parser: an apostrophe in JSX text ("don't") ends at the line break, and its remaining text is still
 * scanned as a string segment, so nothing is lost; at worst a `claim-ok` comment later on that same line is missed.
 */
export function lex(text) {
  const src = String(text).replace(/\r\n?/g, '\n');
  const n = src.length;
  const segments = [];
  const comments = [];
  const out = []; // code-only view: strings/comments blanked, newlines kept
  let i = 0;
  let line = 1;

  const blank = (s) => s.replace(/[^\n]/g, ' ');
  const lineStartText = () => {
    const nl = out.lastIndexOf('\n');
    return out.slice(nl + 1).join('');
  };
  const prevSignificant = () => {
    for (let k = out.length - 1; k >= 0; k--) if (!/\s/.test(out[k])) return out[k];
    return '';
  };
  const prevWord = () => {
    const s = out.join('').trimEnd();
    const m = s.match(/([A-Za-z_$][\w$]*)$/);
    return m ? m[1] : '';
  };

  function readQuoted(q) {
    const startLine = line;
    let j = i + 1;
    let buf = '';
    while (j < n && src[j] !== '\n') {
      if (src[j] === '\\' && j + 1 < n) { buf += src[j] + src[j + 1]; j += 2; continue; }
      if (src[j] === q) break;
      buf += src[j++];
    }
    const closed = src[j] === q;
    segments.push({ text: buf, line: startLine, kind: 'string' });
    const raw = src.slice(i, closed ? j + 1 : j);
    out.push(...blank(raw));
    i += raw.length;
  }

  function readTemplate() {
    const startLine = line;
    let buf = '';
    let bufLine = line;
    out.push(' ');
    i++; // opening backtick
    const flush = () => { if (buf.trim()) segments.push({ text: buf, line: bufLine, kind: 'template' }); buf = ''; };
    while (i < n) {
      const c = src[i];
      if (c === '\\' && i + 1 < n) { buf += c + src[i + 1]; if (src[i + 1] === '\n') { line++; out.push(' ', '\n'); } else out.push(' ', ' '); i += 2; continue; }
      if (c === '`') { out.push(' '); i++; break; }
      if (c === '$' && src[i + 1] === '{') {
        flush();
        out.push(' ', ' ');
        i += 2;
        lexCode(true);
        bufLine = line;
        continue;
      }
      if (c === '\n') { line++; out.push('\n'); buf += c; i++; continue; }
      buf += c;
      out.push(' ');
      i++;
    }
    flush();
    void startLine;
  }

  function readRegex() {
    let j = i + 1;
    let inClass = false;
    while (j < n && src[j] !== '\n') {
      if (src[j] === '\\') { j += 2; continue; }
      if (src[j] === '[') inClass = true;
      else if (src[j] === ']') inClass = false;
      else if (src[j] === '/' && !inClass) { j++; break; }
      j++;
    }
    while (j < n && /[a-z]/i.test(src[j])) j++;
    out.push(...blank(src.slice(i, j)));
    i = j;
  }

  function lexCode(inTemplateExpr) {
    let depth = 0;
    while (i < n) {
      const c = src[i];
      const d = src[i + 1];
      if (c === '\n') { line++; out.push('\n'); i++; continue; }
      if (c === '/' && d === '/') {
        let j = i + 2;
        while (j < n && src[j] !== '\n') j++;
        const before = lineStartText();
        comments.push({ text: src.slice(i + 2, j), startLine: line, endLine: line, standalone: /^[\s{]*$/.test(before) });
        out.push(...blank(src.slice(i, j)));
        i = j;
        continue;
      }
      if (c === '/' && d === '*') {
        let j = src.indexOf('*/', i + 2);
        j = j === -1 ? n : j + 2;
        const raw = src.slice(i, j);
        const nls = (raw.match(/\n/g) ?? []).length;
        const before = lineStartText();
        comments.push({ text: raw.slice(2, raw.endsWith('*/') ? -2 : undefined), startLine: line, endLine: line + nls, standalone: /^[\s{]*$/.test(before) });
        out.push(...blank(raw));
        line += nls;
        i = j;
        continue;
      }
      if (c === '"' || c === "'") { readQuoted(c); continue; }
      if (c === '`') { readTemplate(); continue; }
      if (c === '/' && (REGEX_PREV.has(prevSignificant()) || prevSignificant() === '' || /^(?:return|typeof|case|in|of)$/.test(prevWord())) && prevSignificant() !== '<') { readRegex(); continue; }
      if (c === '{') depth++;
      if (c === '}') {
        if (inTemplateExpr && depth === 0) { out.push(' '); i++; return; }
        depth--;
      }
      out.push(c);
      i++;
    }
  }

  lexCode(false);
  return { segments, comments, codeOnly: out.join('') };
}

/** Tailwind / CSS class list: most tokens are hyphenated or use ":" "/" "[...]". Such strings carry "99%" widths, not claims. */
function looksLikeClassList(s) {
  const tokens = s.trim().split(/\s+/);
  if (tokens.length < 2) return false;
  const classy = tokens.filter((t) => /^[!\w:\[\]\-\/.%]+$/.test(t) && /[-:/[]/.test(t)).length;
  return classy / tokens.length >= 0.6;
}

/** JSX text runs: text that sits between `>` / `}` and `<` / `{` in the code-only view. */
function jsxTextSegments(codeOnly) {
  const segs = [];
  const lineAt = (idx) => 1 + (codeOnly.slice(0, idx).match(/\n/g) ?? []).length;
  for (const re of [/>([^<>{}]+)(?=[<{])/g, /\}([^<>{}]+)(?=<)/g]) {
    for (const m of codeOnly.matchAll(re)) {
      if (m.index > 0 && codeOnly[m.index - 1] === '=') continue; // `=>`
      if (!/[A-Za-z]{2}/.test(m[1])) continue;
      const lead = m[1].match(/^\s*/)[0].length;
      segs.push({ text: m[1], line: lineAt(m.index + 1 + lead), kind: 'jsx' });
    }
  }
  return segs;
}

// ---------------------------------------------------------------------------------------------------------------
// claim-ok markers
// ---------------------------------------------------------------------------------------------------------------

export const MIN_REASON_CHARS = 12;
export const MIN_REASON_WORDS = 3;

/** `claim-ok: <reason>` → reason, or null. The reason must read like a sentence, not a bare id or a shrug. */
export function parseMarker(commentText) {
  const m = /\bclaim-ok:\s*([^\n]*?)\s*(?:\*\/)?\s*$/m.exec(commentText);
  if (!m) return null;
  return { reason: m[1].replace(/\s*\*\/\s*$/, '').trim() };
}
export const reasonProblem = (reason) =>
  reason.length < MIN_REASON_CHARS || reason.split(/\s+/).length < MIN_REASON_WORDS
    ? `claim-ok needs a real reason (${MIN_REASON_WORDS}+ words, ${MIN_REASON_CHARS}+ characters), got "${reason}"`
    : null;

/**
 * Marker coverage. A trailing comment covers its own line(s). A comment standing alone on its line covers its own
 * line(s) and the line right below. Returns Map<line, reason> for markers that carry a valid reason, and a list of
 * markers that are present but invalid (reported, and they cover nothing).
 */
export function markerLines(comments) {
  const covered = new Map();
  const invalid = [];
  for (const c of comments) {
    const mk = parseMarker(c.text);
    if (!mk) continue;
    const bad = reasonProblem(mk.reason);
    if (bad) { invalid.push({ line: c.startLine, message: bad }); continue; }
    const last = c.standalone ? c.endLine + 1 : c.endLine;
    for (let l = c.startLine; l <= last; l++) if (!covered.has(l)) covered.set(l, mk.reason);
  }
  return { covered, invalid };
}

// ---------------------------------------------------------------------------------------------------------------
// Detection
// ---------------------------------------------------------------------------------------------------------------

/**
 * @param {string} text  file contents (.ts or .tsx)
 * @returns {{ occurrences: { line: number, id: string, category: string, token: string, context: string, marker: string|null }[],
 *             invalidMarkers: { line: number, message: string }[] }}
 * `context` is the normalised segment the term sits in (whole JSX run / string / template text), so a register phrase
 * can match wording that wraps over several lines. `marker` is the claim-ok reason that covers the occurrence, if any.
 */
export function findOccurrences(text) {
  const { segments, comments, codeOnly } = lex(text);
  const { covered, invalid } = markerLines(comments);
  const all = [...segments, ...jsxTextSegments(codeOnly)];
  const seen = new Set();
  const occurrences = [];
  for (const seg of all) {
    if (/^\s*(?:https?:\/\/|\/|\.\.?\/|@\/)/.test(seg.text) || looksLikeClassList(seg.text)) continue; // URLs, import paths and class lists are not copy
    const context = normalizeText(seg.text);
    for (const t of TERMS) {
      for (const m of seg.text.matchAll(t.re)) {
        const line = seg.line + (seg.text.slice(0, m.index).match(/\n/g) ?? []).length;
        const token = normalizeText(m[0]);
        const key = `${line}|${t.id}|${token}`;
        if (seen.has(key)) continue; // a jsx run can overlap a string segment; one finding per (line, term, token)
        seen.add(key);
        const marker = covered.get(line) ?? (line !== seg.line ? covered.get(seg.line) : null) ?? null;
        occurrences.push({ line, id: t.id, category: t.category, token, context, marker });
      }
    }
  }
  occurrences.sort((a, b) => a.line - b.line || a.id.localeCompare(b.id));
  return { occurrences, invalidMarkers: invalid };
}
