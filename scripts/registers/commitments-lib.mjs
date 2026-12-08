// scripts/registers/commitments-lib.mjs
//
// Pure helpers for docs/registers/commitments.json (customer commitments register, decision D-10).
// No file system, no network, `now` is injected. The CLI is scripts/registers/check-commitments.mjs.
//
// What this proves: the register is well formed, example rows cannot pass as real commitments, and every
// customer contract file that mentions SLA / DPA / data residency has a real entry covering it.
// What it does NOT prove: that an entry matches the signed document. Only the owner (and counsel) can.

export const COMMITMENT_TYPES = ['sla', 'dpa', 'residency', 'renewal', 'breach_notification', 'other'];
/** The three topics that force an entry when a contract file mentions them. */
export const TRIGGER_TYPES = ['sla', 'dpa', 'residency'];

// Word-boundary patterns. Deliberately narrow: "region" alone is NOT a residency mention.
export const TRIGGER_PATTERNS = {
  sla: [/\bSLA\b/, /\bservice[- ]level (?:agreement|commitment|objective)s?\b/i, /\buptime (?:commitment|guarantee)\b/i],
  dpa: [/\bDPA\b/, /\bdata[- ]processing (?:agreement|addendum|terms)\b/i],
  residency: [/\bdata[- ]residency\b/i, /\bdata[- ]locali[sz]ation\b/i, /\b(?:stored|hosted|processed) (?:exclusively |only )?in (?:the )?(?:EU|European Union|UK|United Kingdom|Canada|Germany|United States|US)\b/i],
};

const ID_RE = /^[a-z0-9][a-z0-9:._-]*$/i;
const PLACEHOLDER_RE = /\b(?:TODO|TBD|XXX|EXAMPLE|PLACEHOLDER)\b|\[(?:VERIFY|COUNSEL)\]/i;
const isoDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const nonEmpty = (s, min = 2) => typeof s === 'string' && s.trim().length >= min;
const posInt = (n) => Number.isInteger(n) && n > 0;

/** Normalise a contract path so "contracts\\a.md" and "./a.md" compare equal. */
export const normPath = (p) => String(p).replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');

/** Which trigger topics a contract text mentions. */
export function detectTopics(text) {
  const found = [];
  for (const [topic, regs] of Object.entries(TRIGGER_PATTERNS)) {
    if (regs.some((r) => r.test(text))) found.push(topic);
  }
  return found;
}

function validateTerms(terms, label, errors) {
  if (terms === undefined) return;
  if (!terms || typeof terms !== 'object' || Array.isArray(terms)) { errors.push(`${label}: "terms" must be an object`); return; }
  if (terms.uptimePct !== undefined && !(typeof terms.uptimePct === 'number' && terms.uptimePct > 0 && terms.uptimePct <= 100)) errors.push(`${label}: terms.uptimePct must be a number in (0, 100]`);
  if (terms.residencyRegion !== undefined && !nonEmpty(terms.residencyRegion)) errors.push(`${label}: terms.residencyRegion must be a non-empty string`);
  for (const k of ['breachNoticeHours', 'renewalNoticeDays', 'creditCapPct']) {
    if (terms[k] !== undefined && !(k === 'creditCapPct' ? (typeof terms[k] === 'number' && terms[k] >= 0 && terms[k] <= 100) : posInt(terms[k]))) {
      errors.push(`${label}: terms.${k} has an invalid value`);
    }
  }
}

/**
 * Validate the register document.
 * errors   → the register is broken (CI fails)
 * warnings → hygiene only
 */
export function validateRegister(reg, now = new Date()) {
  const errors = [];
  const warnings = [];
  if (!reg || typeof reg !== 'object' || Array.isArray(reg)) return { errors: ['register: must be a JSON object'], warnings, entries: [] };
  if (reg.version !== 1) errors.push('register: "version" must be 1');
  if (!Array.isArray(reg.commitments)) { errors.push('register: "commitments" must be an array'); return { errors, warnings, entries: [] }; }

  const ids = new Set();
  const entries = [];
  for (const [i, e] of reg.commitments.entries()) {
    const label = `commitments[${i}]${e?.id ? ` "${e.id}"` : ''}`;
    if (!e || typeof e !== 'object' || Array.isArray(e)) { errors.push(`${label}: must be an object`); continue; }
    if (typeof e.id !== 'string' || !ID_RE.test(e.id)) { errors.push(`${label}: id must match ${ID_RE}`); continue; }
    if (ids.has(e.id)) { errors.push(`${label}: duplicate id`); continue; }
    ids.add(e.id);

    const isExample = e.example === true;
    if (e.example !== undefined && typeof e.example !== 'boolean') errors.push(`${label}: "example" must be true or omitted`);
    if (!isExample && /example/i.test(e.id)) errors.push(`${label}: an id containing "example" must set "example": true`);

    if (!nonEmpty(e.customer)) errors.push(`${label}: "customer" is required`);
    if (!Array.isArray(e.types) || !e.types.length || e.types.some((t) => !COMMITMENT_TYPES.includes(t))) {
      errors.push(`${label}: "types" must be a non-empty array of ${COMMITMENT_TYPES.join(' | ')}`);
    }
    if (!nonEmpty(e.owner)) errors.push(`${label}: "owner" is required`);
    if (!nonEmpty(e.summary, 10)) errors.push(`${label}: "summary" (what was promised, 10+ characters) is required`);
    validateTerms(e.terms, label, errors);

    const src = e.source;
    if (!src || typeof src !== 'object') errors.push(`${label}: "source" (the signed document) is required`);
    else {
      if (!nonEmpty(src.document)) errors.push(`${label}: source.document (title of the signed document) is required`);
      let u = null; try { u = new URL(String(src.link)); } catch { /* reported below */ }
      if (!u || u.protocol !== 'https:' || !u.hostname.includes('.')) errors.push(`${label}: source.link must be an absolute https:// link to the signed document`);
      if (!isoDate(src.signedOn)) errors.push(`${label}: source.signedOn must be a real YYYY-MM-DD date`);
      else if (Date.parse(`${src.signedOn}T00:00:00Z`) > now.getTime()) errors.push(`${label}: source.signedOn is in the future`);
      if (src.effectiveUntil !== undefined && !isoDate(src.effectiveUntil)) errors.push(`${label}: source.effectiveUntil must be a real YYYY-MM-DD date`);
    }
    if (!isoDate(e.reviewedOn)) errors.push(`${label}: reviewedOn must be a real YYYY-MM-DD date`);
    else if (Date.parse(`${e.reviewedOn}T00:00:00Z`) > now.getTime() + 864e5) errors.push(`${label}: reviewedOn is in the future`);

    if (e.contractFiles !== undefined && (!Array.isArray(e.contractFiles) || e.contractFiles.some((f) => !nonEmpty(f, 3)))) {
      errors.push(`${label}: "contractFiles" must be an array of paths relative to the contracts folder`);
    }

    // Real rows must be real: no placeholders. Example rows may hold placeholders but must say so.
    if (!isExample) {
      const flat = JSON.stringify(e);
      if (PLACEHOLDER_RE.test(flat)) errors.push(`${label}: a real commitment must not contain TODO/TBD/EXAMPLE/[VERIFY]/[COUNSEL] placeholders (resolve them or keep the row out of the register)`);
      if (/example\.(?:com|org|net)/i.test(flat)) errors.push(`${label}: a real commitment must not link to example.com`);
    } else if (!nonEmpty(e.exampleNote, 15)) {
      errors.push(`${label}: an example row needs "exampleNote" explaining that it is documentation only (15+ characters)`);
    }
    entries.push(e);
  }
  const real = entries.filter((e) => e.example !== true).length;
  if (real === 0) warnings.push('register has no real commitments yet: it is empty on purpose until the owner transcribes them from signed documents (decision D-10)');
  return { errors, warnings, entries };
}

/**
 * Coverage rule: every contract file that mentions SLA / DPA / residency needs at least one REAL (non-example)
 * entry whose contractFiles lists that file and whose types include every topic the file mentions.
 * @param {{ path: string, text: string }[]} files  contract files (paths relative to the contracts folder)
 */
export function evaluateCoverage(files, reg) {
  const entries = (Array.isArray(reg?.commitments) ? reg.commitments : []).filter((e) => e && typeof e === 'object' && e.example !== true);
  const violations = [];
  const covered = [];
  const skipped = [];
  for (const f of files) {
    const path = normPath(f.path);
    const topics = detectTopics(f.text);
    if (!topics.length) { skipped.push(path); continue; }
    const mine = entries.filter((e) => Array.isArray(e.contractFiles) && e.contractFiles.some((p) => normPath(p) === path));
    if (!mine.length) { violations.push({ file: path, topics, code: 'no-entry', message: `${path} mentions ${topics.join(', ')} but no commitments entry lists it in contractFiles` }); continue; }
    const have = new Set(mine.flatMap((e) => (Array.isArray(e.types) ? e.types : [])));
    const missing = topics.filter((t) => !have.has(t));
    if (missing.length) violations.push({ file: path, topics, code: 'topic-missing', message: `${path} mentions ${topics.join(', ')} but its entries only cover: ${[...have].join(', ') || 'nothing'} (missing: ${missing.join(', ')})` });
    else covered.push({ file: path, topics, entries: mine.map((e) => e.id) });
  }
  // Real entries that name contract files, none of which were found in the scanned folder (typo, or the file lives elsewhere).
  const present = new Set(files.map((f) => normPath(f.path)));
  const danglingEntries = entries
    .filter((e) => Array.isArray(e.contractFiles) && e.contractFiles.length && !e.contractFiles.some((p) => present.has(normPath(p))))
    .map((e) => e.id);
  return { violations, covered, skipped, danglingEntries };
}
