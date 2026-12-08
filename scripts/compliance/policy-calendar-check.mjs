#!/usr/bin/env node
// scripts/compliance/policy-calendar-check.mjs
//
// Validates docs/registers/policy-calendar.json against the policy files that really exist in
// docs/compliance/policies/ and against the table in docs/compliance/policies/README.md.
//
//   node scripts/compliance/policy-calendar-check.mjs            validate (exit 1 on any error)
//   node scripts/compliance/policy-calendar-check.mjs --write    append a draft entry for every policy file that has none
//                                                                (existing entries are never modified or removed)
//   node scripts/compliance/policy-calendar-check.mjs --strict   TODO(owner) placeholders become errors
//   node scripts/compliance/policy-calendar-check.mjs --json     machine-readable result on stdout
//
// This register holds ownership and review cadence only. It is NEVER the approval record: approvals are bound to a
// SHA-256 of the policy text in the database (/staff/compliance-policies), so this file may not carry "approved".
// READINESS tooling: nothing here shows that a policy is followed or that Vireek is SOC 2 compliant.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { POLICIES_DIR, buildPolicyItems } from './policies.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, '..', '..');
export const CALENDAR_PATH = 'docs/registers/policy-calendar.json';
export const README_PATH = `${POLICIES_DIR}/README.md`;
export const SCHEMA = 'vireek.policy-calendar/v1';
export const TODO = 'TODO(owner)';

/** Access and vulnerability policies are reviewed quarterly; everything else annually. */
export const QUARTERLY_SLUGS = Object.freeze(['access-control', 'vulnerability-management']);
export const CADENCE_DAYS = Object.freeze({ annual: 365, quarterly: 90 });
/** "approved" is deliberately absent: approval lives in compliance_policy_versions, not here. */
export const ALLOWED_STATUS = Object.freeze(['draft', 'in_review']);

const ENTRY_KEYS = new Set(['slug', 'title', 'source_path', 'owner', 'review_cadence', 'review_interval_days', 'next_review', 'status']);
const TOP_KEYS = new Set(['schema', 'disclaimer', 'entries']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const DISCLAIMER = 'Ownership and review-cadence register for the draft policies in docs/compliance/policies/. Every owner and date is a placeholder (TODO(owner)) until a named person fills it. No policy here is approved: approvals are recorded against the exact policy text at /staff/compliance-policies and are not evidence that a policy is followed. Review dates become real only after an approval effective date exists (next_review = effective date + review_interval_days). Not a SOC 2 report or certification.';

export const cadenceFor = (slug) => (QUARTERLY_SLUGS.includes(slug) ? 'quarterly' : 'annual');

export const draftEntry = ({ slug, title, source_path }) => ({
  slug,
  title,
  source_path,
  owner: TODO,
  review_cadence: cadenceFor(slug),
  review_interval_days: CADENCE_DAYS[cadenceFor(slug)],
  next_review: TODO,
  status: 'draft',
});

const isRealDate = (s) => {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** File names linked from the README policy table: rows shaped `| Title | `file.md` |`. */
export function readmeLinkedFiles(readme) {
  return [...String(readme).matchAll(/^\|[^|\n]+\|\s*`([^`\n]+\.md)`\s*\|\s*$/gm)].map((m) => m[1]);
}

/**
 * Pure validation.
 * @param {{calendar:any, policies:{slug:string,source_path:string}[], readmeText:string, strict?:boolean}} input
 * @returns {{errors:string[], warnings:string[]}}
 */
export function validatePolicyCalendar({ calendar, policies, readmeText, strict = false }) {
  const errors = [];
  const warnings = [];
  const err = (m) => errors.push(m);

  if (!calendar || typeof calendar !== 'object' || Array.isArray(calendar)) return { errors: ['calendar must be a JSON object'], warnings };
  for (const k of Object.keys(calendar)) if (!TOP_KEYS.has(k)) err(`unknown top-level key "${k}"`);
  if (calendar.schema !== SCHEMA) err(`schema must be "${SCHEMA}"`);
  if (typeof calendar.disclaimer !== 'string' || calendar.disclaimer.length < 40) err('disclaimer is missing or too short');
  if (!Array.isArray(calendar.entries)) return { errors: [...errors, 'entries must be an array'], warnings };

  const onDisk = new Map(policies.map((p) => [p.slug, p]));
  const seen = new Set();
  for (const [i, e] of calendar.entries.entries()) {
    const at = `entries[${i}]${e && e.slug ? ` (${e.slug})` : ''}`;
    if (!e || typeof e !== 'object' || Array.isArray(e)) { err(`${at}: must be an object`); continue; }
    for (const k of Object.keys(e)) if (!ENTRY_KEYS.has(k)) err(`${at}: unknown key "${k}"`);
    for (const k of ENTRY_KEYS) if (!(k in e)) err(`${at}: missing "${k}"`);
    if (typeof e.slug !== 'string') continue;
    if (seen.has(e.slug)) err(`${at}: duplicate slug`);
    seen.add(e.slug);

    const file = onDisk.get(e.slug);
    if (!file) err(`${at}: no policy file ${POLICIES_DIR}/${e.slug}.md exists`);
    else if (e.source_path !== file.source_path) err(`${at}: source_path must be "${file.source_path}"`);
    if (typeof e.title !== 'string' || e.title.trim().length < 3) err(`${at}: title is empty`);

    if (typeof e.owner !== 'string' || e.owner.trim() === '') err(`${at}: owner must be a name/role or ${TODO}`);
    else if (strict && e.owner === TODO) err(`${at}: owner is still ${TODO}`);

    if (!(e.review_cadence in CADENCE_DAYS)) err(`${at}: review_cadence must be one of ${Object.keys(CADENCE_DAYS).join(', ')}`);
    else {
      if (e.review_interval_days !== CADENCE_DAYS[e.review_cadence]) err(`${at}: review_interval_days must be ${CADENCE_DAYS[e.review_cadence]} for ${e.review_cadence}`);
      if (QUARTERLY_SLUGS.includes(e.slug) && e.review_cadence !== 'quarterly') err(`${at}: access and vulnerability policies must be reviewed quarterly`);
    }

    if (e.next_review === TODO) {
      if (strict) err(`${at}: next_review is still ${TODO}`);
    } else if (!isRealDate(e.next_review)) err(`${at}: next_review must be ${TODO} or a real YYYY-MM-DD date`);

    if (e.status === 'approved') err(`${at}: status "approved" is not allowed here; record approvals at /staff/compliance-policies`);
    else if (!ALLOWED_STATUS.includes(e.status)) err(`${at}: status must be one of ${ALLOWED_STATUS.join(', ')}`);
  }
  for (const p of policies) if (!seen.has(p.slug)) err(`policy file ${p.source_path} has no calendar entry (run with --write)`);

  // README table: lists exactly the policy files that exist.
  const linked = readmeLinkedFiles(readmeText);
  const names = new Set(policies.map((p) => `${p.slug}.md`));
  const dup = linked.filter((f, i) => linked.indexOf(f) !== i);
  for (const f of new Set(dup)) err(`${README_PATH}: lists ${f} more than once`);
  for (const f of linked) if (!names.has(f)) err(`${README_PATH}: lists ${f}, which does not exist in ${POLICIES_DIR}/`);
  for (const f of names) if (!linked.includes(f)) err(`${README_PATH}: does not list ${f}`);
  if (linked.length === 0) err(`${README_PATH}: no policy table found`);
  return { errors, warnings };
}

export function loadInputs(root = REPO_ROOT) {
  const calPath = join(root, CALENDAR_PATH);
  let calendar = null;
  let parseError = null;
  if (existsSync(calPath)) {
    try { calendar = JSON.parse(readFileSync(calPath, 'utf8')); } catch (e) { parseError = e.message; }
  }
  const readmePath = join(root, README_PATH);
  return {
    calPath,
    calendar,
    parseError,
    policies: buildPolicyItems(root),
    readmeText: existsSync(readmePath) ? readFileSync(readmePath, 'utf8') : '',
  };
}

/** Adds draft entries for policy files without one; never touches or removes existing entries. */
export function addMissingEntries(calendar, policies) {
  const base = calendar && typeof calendar === 'object' && Array.isArray(calendar.entries)
    ? calendar
    : { schema: SCHEMA, disclaimer: DISCLAIMER, entries: [] };
  const have = new Set(base.entries.map((e) => e && e.slug));
  const added = policies.filter((p) => !have.has(p.slug)).map(draftEntry);
  return { calendar: { ...base, entries: [...base.entries, ...added] }, added: added.map((a) => a.slug) };
}

function main(argv) {
  const known = ['--write', '--strict', '--json'];
  const bad = argv.filter((a) => !known.includes(a));
  if (bad.length) { console.error(`unknown option: ${bad.join(' ')}`); return 1; }
  const WRITE = argv.includes('--write');
  let inp;
  try { inp = loadInputs(); } catch (e) { console.error(`error: ${e.message}`); return 1; }
  if (inp.parseError) { console.error(`error: ${CALENDAR_PATH} is not valid JSON: ${inp.parseError}`); return 1; }
  let added = [];
  if (WRITE) {
    const r = addMissingEntries(inp.calendar, inp.policies);
    added = r.added;
    if (added.length || !inp.calendar) {
      writeFileSync(inp.calPath, `${JSON.stringify(r.calendar, null, 2)}\n`);
      inp.calendar = r.calendar;
    }
  } else if (!inp.calendar) {
    console.error(`error: ${CALENDAR_PATH} not found (run with --write to create it)`);
    return 1;
  }
  const { errors, warnings } = validatePolicyCalendar({ calendar: inp.calendar, policies: inp.policies, readmeText: inp.readmeText, strict: argv.includes('--strict') });
  if (argv.includes('--json')) console.log(JSON.stringify({ errors, warnings, added }, null, 2));
  else {
    if (added.length) console.log(`added draft entries: ${added.join(', ')}`);
    for (const w of warnings) console.warn(`warning: ${w}`);
    for (const e of errors) console.error(`error: ${e}`);
    console.log(errors.length ? `FAIL: ${errors.length} error(s)` : `ok: ${inp.calendar.entries.length} policies, all draft`);
  }
  return errors.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
