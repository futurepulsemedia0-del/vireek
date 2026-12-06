#!/usr/bin/env node
// scripts/claims-gate/check-src-claims.mjs   (npm run claims:src)
//
// Source-code claims gate. Every compliance / uptime / security term in src/**/*.{ts,tsx} (tests excluded) must be one of:
//   1. covered by a NON-EXPIRED entry in docs/claims-register.json (same matching and evidence rules as claims:gate), or
//   2. an exemption in that register, or
//   3. explicitly marked in the source:  // claim-ok: <reason>   (3+ words; same line, or the line above)
// Anything else is "unresolved". Unresolved occurrences that existed when the baseline was written are grandfathered;
// the RATCHET says the count may only go down, per file and per term.
//
//   node scripts/claims-gate/check-src-claims.mjs [--mode warn|enforce] [--json] [--now YYYY-MM-DD]
//        [--write-baseline [--allow-increase]] [--list]
//
// Mode (default: the "mode" field of the baseline file, which starts as "warn"):
//   warn     prints findings and GitHub ::warning annotations, exits 0.
//   enforce  exits 1 on: unresolved count above baseline, invalid claim-ok, or baseline slack (improvement not locked in).
// Exit 2 = the tool or its inputs are broken (unreadable register, malformed baseline), in either mode.
//
// This gate checks that wording is VOUCHED FOR. It cannot check that the claim is TRUE; a named human owner does that.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { findOccurrences, TERM_IDS } from './src-terms.mjs';
import { evaluateDetections, validateRegister } from './register.mjs';

export const SRC_DIR = 'src';
export const REGISTER = 'docs/claims-register.json';
export const BASELINE = 'scripts/claims-gate/src-claims.baseline.json';
export const EXTS = ['.ts', '.tsx'];
/** Never scanned: tests, stories, type declarations, test support dirs, and the wording registry that states what NOT to say. */
export const SKIP = [
  /\.(test|spec|stories)\.[cm]?[jt]sx?$/, /\.built\.test\./, /\.d\.ts$/,
  /(^|\/)__(tests|mocks|fixtures)__\//, /(^|\/)src\/test\//, /(^|\/)dev\//,
  /^src\/lib\/trust\/claims\.ts$/,
];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const posix = (p) => p.split(path.sep).join('/');

export function* walk(root, rel = SRC_DIR) {
  const dir = path.join(root, rel);
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const child = posix(path.join(rel, e.name));
    if (e.isDirectory()) { if (!['node_modules', 'dist', '.git'].includes(e.name)) yield* walk(root, child); }
    else if (EXTS.includes(path.extname(e.name)) && !SKIP.some((r) => r.test(child))) yield child;
  }
}

/** Count map: { [file]: { [termId]: n } }  — only unresolved occurrences. */
export function countsOf(violations) {
  const out = {};
  for (const v of violations) {
    const f = (out[v.file] ??= {});
    f[v.pattern] = (f[v.pattern] ?? 0) + 1;
  }
  return out;
}
export const totalOf = (counts) => Object.values(counts).reduce((a, f) => a + Object.values(f).reduce((x, y) => x + y, 0), 0);

/**
 * The ratchet. `grown`: (file, term) pairs above baseline (new unresolved occurrences, including files not in the baseline).
 * `slack`: (file, term) pairs where the baseline is higher than reality — an improvement that has not been locked in.
 */
export function compareToBaseline(current, baselineFiles) {
  const grown = [];
  const slack = [];
  const files = new Set([...Object.keys(current), ...Object.keys(baselineFiles)]);
  for (const file of [...files].sort()) {
    const ids = new Set([...Object.keys(current[file] ?? {}), ...Object.keys(baselineFiles[file] ?? {})]);
    for (const id of [...ids].sort()) {
      const now = current[file]?.[id] ?? 0;
      const was = baselineFiles[file]?.[id] ?? 0;
      if (now > was) grown.push({ file, id, was, now });
      else if (now < was) slack.push({ file, id, was, now });
    }
  }
  return { grown, slack };
}

export function validateBaseline(b) {
  const errors = [];
  if (!b || typeof b !== 'object') return ['baseline must be a JSON object'];
  if (b.version !== 1) errors.push('baseline.version must be 1');
  if (!['warn', 'enforce'].includes(b.mode)) errors.push('baseline.mode must be "warn" or "enforce"');
  if (!b.files || typeof b.files !== 'object' || Array.isArray(b.files)) errors.push('baseline.files must be an object');
  else {
    for (const [f, ids] of Object.entries(b.files)) {
      if (!ids || typeof ids !== 'object') { errors.push(`baseline.files["${f}"] must be an object`); continue; }
      for (const [id, n] of Object.entries(ids)) {
        if (!TERM_IDS.includes(id)) errors.push(`baseline.files["${f}"]: unknown term id "${id}"`);
        if (!Number.isInteger(n) || n < 1) errors.push(`baseline.files["${f}"]["${id}"] must be a positive integer`);
      }
    }
  }
  return errors;
}

export function renderBaseline(mode, counts) {
  const files = {};
  for (const f of Object.keys(counts).sort()) {
    files[f] = {};
    for (const id of Object.keys(counts[f]).sort()) files[f][id] = counts[f][id];
  }
  return `${JSON.stringify({
    version: 1,
    mode,
    note: 'Ratchet for npm run claims:src. Counts are UNRESOLVED compliance/uptime/security terms per file and term; they may only go down. Do not raise a number by hand: vouch for the wording instead (register entry or // claim-ok: <reason>). See docs/compliance/claims-gate.md.',
    total: totalOf(counts),
    files,
  }, null, 2)}\n`;
}

/** Scan files → { detections, invalidMarkers, markerCount }. `read(file)` returns the file text. */
export function scanFiles(files, read) {
  const detections = [];
  const invalidMarkers = [];
  const marked = [];
  for (const file of files) {
    const { occurrences, invalidMarkers: bad } = findOccurrences(read(file));
    for (const b of bad) invalidMarkers.push({ file, ...b });
    for (const o of occurrences) {
      if (o.marker) marked.push({ file, line: o.line, pattern: o.id, token: o.token, reason: o.marker });
      else detections.push({ file, line: o.line, id: o.id, kind: o.category, token: o.token, context: o.context });
    }
  }
  return { detections, invalidMarkers, marked };
}

function parseArgs(argv) {
  const a = { now: new Date(), json: false, mode: null, writeBaseline: false, allowIncrease: false, list: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--now') {
      const v = argv[++i];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) throw new Error('--now needs YYYY-MM-DD');
      a.now = new Date(`${v}T00:00:00Z`);
    } else if (k === '--mode') {
      a.mode = argv[++i];
      if (!['warn', 'enforce'].includes(a.mode)) throw new Error('--mode must be warn or enforce');
    } else if (k === '--json') a.json = true;
    else if (k === '--write-baseline') a.writeBaseline = true;
    else if (k === '--allow-increase') a.allowIncrease = true;
    else if (k === '--list') a.list = true;
    else throw new Error(`unknown argument: ${k}`);
  }
  return a;
}

const annotate = (level, file, line, msg) =>
  process.env.GITHUB_ACTIONS ? console.log(`::${level} file=${file},line=${line}::${msg.replace(/\n/g, ' ')}`) : null;

export async function main(argv = process.argv.slice(2), root = ROOT) {
  const args = parseArgs(argv);
  const abs = (rel) => path.join(root, rel);
  const fail = (msg) => { console.error(`[claims:src] ${msg}`); return 2; };

  let register;
  try { register = JSON.parse(readFileSync(abs(REGISTER), 'utf8')); } catch (e) { return fail(`${REGISTER} is missing or not valid JSON: ${e.message}`); }
  const reg = validateRegister(register, args.now);

  let baseline = null;
  if (existsSync(abs(BASELINE))) {
    try { baseline = JSON.parse(readFileSync(abs(BASELINE), 'utf8')); } catch (e) { return fail(`${BASELINE} is not valid JSON: ${e.message}`); }
    const problems = validateBaseline(baseline);
    if (problems.length) return fail(`${BASELINE} is invalid:\n  ${problems.join('\n  ')}`);
  } else if (!args.writeBaseline) {
    return fail(`${BASELINE} is missing. Create it once with: node scripts/claims-gate/check-src-claims.mjs --write-baseline`);
  }

  const files = [...walk(root)].sort();
  const { detections, invalidMarkers, marked } = scanFiles(files, (f) => readFileSync(abs(f), 'utf8'));
  const result = evaluateDetections(detections, register, args.now);
  const current = countsOf(result.violations);

  if (args.list) {
    for (const v of result.violations) console.log(`${v.file}:${v.line}  [${v.pattern}] ${v.code}  "${v.token}"`);
    console.log(`${result.violations.length} unresolved`);
    return 0;
  }

  if (args.writeBaseline) {
    const { grown } = compareToBaseline(current, baseline?.files ?? {});
    if (baseline && grown.length && !args.allowIncrease) {
      console.error('[claims:src] refusing to write a baseline that is HIGHER than the committed one (the ratchet only goes down):');
      for (const g of grown) console.error(`  ${g.file} [${g.id}] ${g.was} -> ${g.now}`);
      console.error('Vouch for the wording (register entry or // claim-ok: <reason>), or pass --allow-increase for a reviewed exception (e.g. a file rename).');
      return 1;
    }
    mkdirSync(path.dirname(abs(BASELINE)), { recursive: true });
    writeFileSync(abs(BASELINE), renderBaseline(args.mode ?? baseline?.mode ?? 'warn', current));
    console.log(`[claims:src] wrote ${BASELINE}: ${totalOf(current)} unresolved occurrence(s) in ${Object.keys(current).length} file(s).`);
    return 0;
  }

  const mode = args.mode ?? baseline.mode;
  const { grown, slack } = compareToBaseline(current, baseline.files);
  const grownKeys = new Set(grown.map((g) => `${g.file}|${g.id}`));
  // Only occurrences in a (file, term) pair that GREW are reported line by line; grandfathered ones stay quiet.
  const fresh = result.violations.filter((v) => grownKeys.has(`${v.file}|${v.pattern}`));

  if (args.json) {
    console.log(JSON.stringify({
      mode, registerErrors: reg.errors, invalidMarkers, grown, slack,
      unresolved: result.violations.length, baselineTotal: totalOf(baseline.files),
      covered: result.covered.length, exempt: result.exempt.length, marked: marked.length,
    }, null, 2));
  } else {
    const level = mode === 'enforce' ? 'error' : 'warning';
    for (const e of reg.errors) { console.error(`REGISTER  ${e}`); }
    for (const b of invalidMarkers) { console.error(`MARKER    ${b.file}:${b.line}  ${b.message}`); annotate(level, b.file, b.line, b.message); }
    for (const v of fresh) {
      const msg = `"${v.token}" [${v.pattern}] is not vouched for (${v.code}): add a non-expired docs/claims-register.json entry, or mark it \`// claim-ok: <reason>\`, or reword.`;
      console.error(`CLAIM     ${v.file}:${v.line}  ${msg}`);
      annotate(level, v.file, v.line, msg);
    }
    for (const g of grown) console.error(`RATCHET   ${g.file} [${g.id}] unresolved ${g.was} -> ${g.now} (baseline allows ${g.was})`);
    for (const s of slack) console.warn(`slack     ${s.file} [${s.id}] baseline ${s.was}, now ${s.now}: lock in the improvement with --write-baseline`);
    for (const w of reg.warnings) console.warn(`warning   ${w}`);
    console.log(`[claims:src] mode=${mode} · ${files.length} file(s) · ${detections.length + marked.length} term occurrence(s): ${result.covered.length} covered by register, ${result.exempt.length} exempt, ${marked.length} claim-ok, ${result.violations.length} unresolved (baseline ${totalOf(baseline.files)}).`);
  }

  const problems = grown.length + invalidMarkers.length + reg.errors.length + slack.length;
  if (!problems) return 0;
  if (mode === 'enforce') { if (!args.json) console.error('[claims:src] FAILED (enforce mode).'); return 1; }
  if (!args.json) console.warn('[claims:src] warn mode: not failing the build. Set "mode": "enforce" in the baseline file when the list is clean enough to block merges.');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then((c) => process.exit(c), (e) => { console.error(e); process.exit(2); });
}
