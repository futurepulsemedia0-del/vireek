#!/usr/bin/env node
// npm run check:vuln-sla — keeps vulnerability SLA numbers consistent (decision D-3).
//   1. docs/security/vulnerability-sla.json is the single source of truth.
//   2. docs/compliance/cra-vulnerability-handling.md section 6 table and SECURITY.md must match it.
//   3. Public copy (src, public, content; tests excluded) must contain no OTHER vulnerability/remediation
//      time numbers. While "published": false, it must contain none at all.
//   Escape hatch for a regulatory deadline (CRA 24h/72h, GDPR 72h): add `sla-check-allow: <reason>` on the line.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCAN = ['src', 'public', 'content'];
const EXT = new Set(['.ts', '.tsx', '.json', '.md', '.txt', '.html', '.mdx']);
const SKIP = [/\.test\.[tj]sx?$/, /\.built\.test\./, /\/node_modules\//, /public\/sitemap[^/]*\.xml$/, /openapi\.json$/];
const TOPIC = /(vulnerab|remediat|\bpatch(ed|es|ing)?\b|security fix|\bcve\b|severity (assessment|rating)|acknowledg\w*\s+(new\s+)?(security\s+)?reports?)/i;
const TIME = /\b(\d+)\s*(business\s+)?(hours?|days?)\b/gi;

export function expectedFromConfig(cfg) {
  const r = cfg.remediation;
  const n = (o) => [o.mitigateHours && ['hours', o.mitigateHours], o.fixDays && ['days', o.fixDays]].filter(Boolean);
  return {
    critical: [...n(r.critical.exploited), ...n(r.critical.notExploited)],
    high: [...n(r.high.exploited), ...n(r.high.notExploited)],
    medium: [...n(r.medium.exploited), ...n(r.medium.notExploited)],
    low: [],
  };
}
// unit is 'days' | 'hours' | 'business days'
const timesIn = (s) => [...s.matchAll(TIME)].map((m) => [(m[2] ? 'business ' : '') + m[3].toLowerCase().replace(/s$/, '') + 's', Number(m[1])]);

export function checkCraTable(md, cfg) {
  const problems = [];
  const exp = expectedFromConfig(cfg);
  const start = md.indexOf('## 6. Remediation');
  if (start === -1) return ['cra doc: section "## 6. Remediation" not found'];
  const seen = new Set();
  for (const line of md.slice(start).split(/\r?\n/)) {
    const m = line.match(/^\|\s*(critical|high|medium|low)\s*\|/i);
    if (!m) continue;
    const sev = m[1].toLowerCase();
    seen.add(sev);
    const got = JSON.stringify(timesIn(line));
    if (got !== JSON.stringify(exp[sev])) problems.push(`cra doc: row "${sev}" has ${got}, config expects ${JSON.stringify(exp[sev])}`);
  }
  for (const s of Object.keys(exp)) if (!seen.has(s)) problems.push(`cra doc: row "${s}" missing`);
  return problems;
}

export function checkSecurityMd(md, cfg) {
  const get = (label) => (md.match(new RegExp(`\\|\\s*${label}\\s*\\|\\s*within\\s+(\\d+)\\s+business days`, 'i')) ?? [])[1];
  const problems = [];
  const a = Number(get('Acknowledge report')), i = Number(get('Initial assessment'));
  if (a !== cfg.reporterContact.acknowledgeBusinessDays) problems.push(`SECURITY.md: acknowledge is ${a || 'missing'}, config says ${cfg.reporterContact.acknowledgeBusinessDays}`);
  if (i !== cfg.reporterContact.initialAssessmentBusinessDays) problems.push(`SECURITY.md: initial assessment is ${i || 'missing'}, config says ${cfg.reporterContact.initialAssessmentBusinessDays}`);
  return problems;
}

/** lines: [{file, n, text}] -> problems */
export function checkPublicCopy(lines, cfg) {
  // Reporter-contact targets (SECURITY.md) are already public, so they are always allowed.
  // Remediation (fix) targets are allowed in public copy only once "published": true.
  const allowed = new Set([`business days:${cfg.reporterContact.acknowledgeBusinessDays}`, `business days:${cfg.reporterContact.initialAssessmentBusinessDays}`]);
  if (cfg.published) for (const t of Object.values(expectedFromConfig(cfg)).flat()) allowed.add(t.join(':'));
  const out = [];
  for (const { file, n, text } of lines) {
    if (!TOPIC.test(text) || /sla-check-allow:\s*\S/.test(text)) continue;
    for (const [unit, num] of timesIn(text)) {
      if (!allowed.has(`${unit}:${num}`)) out.push(`${file}:${n}: unapproved vulnerability time number "${num} ${unit}" (${cfg.published ? 'not in docs/security/vulnerability-sla.json' : 'remediation targets are not published: published=false'})`);
    }
  }
  return out;
}

function walk(dir, acc = []) {
  for (const e of readdirSync(dir)) {
    const p = path.join(dir, e);
    const rel = path.relative(ROOT, p).split(path.sep).join('/');
    if (SKIP.some((r) => r.test('/' + rel))) continue;
    const st = statSync(p);
    if (st.isDirectory()) walk(p, acc); else if (EXT.has(path.extname(p))) acc.push(p);
  }
  return acc;
}

function main() {
  const read = (f) => readFileSync(path.join(ROOT, f), 'utf8');
  const cfg = JSON.parse(read('docs/security/vulnerability-sla.json'));
  const lines = [];
  for (const d of SCAN) for (const f of walk(path.join(ROOT, d))) {
    readFileSync(f, 'utf8').split(/\r?\n/).forEach((text, i) => lines.push({ file: path.relative(ROOT, f), n: i + 1, text }));
  }
  const problems = [
    ...checkCraTable(read('docs/compliance/cra-vulnerability-handling.md'), cfg),
    ...checkSecurityMd(read('SECURITY.md'), cfg),
    ...checkPublicCopy(lines, cfg),
  ];
  if (problems.length) { console.error(`✖ vulnerability SLA check: ${problems.length} problem(s)`); problems.forEach((p) => console.error('  - ' + p)); process.exit(1); }
  console.log(`✔ vulnerability SLA numbers consistent (published=${cfg.published}, ${lines.length} public lines scanned).`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
