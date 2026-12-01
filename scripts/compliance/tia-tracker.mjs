#!/usr/bin/env node
// scripts/compliance/tia-tracker.mjs
//
// Transfer Impact Assessment (TIA) tracker: one row per sub-processor.
//   source of the processor list : src/lib/subprocessors.ts (never copied, so it cannot drift)
//   progress records             : docs/compliance/tia/tracker.json (only processors with progress need an entry;
//                                  every other listed processor is "not_started")
//   generated table              : docs/compliance/tia/README.md between the GENERATED:tia-tracker markers
//
//   node scripts/compliance/tia-tracker.mjs            print the table
//   node scripts/compliance/tia-tracker.mjs --write    rewrite the table in README.md
//   node scripts/compliance/tia-tracker.mjs --check    CI gate: tracker valid AND table fresh (exit 1 otherwise)
//
// This tool records progress. It never decides a legal outcome: a conclusion is only accepted once a row is
// "approved" with a named reviewer, a review date and a counsel reference.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const STATUSES = ['not_started', 'in_progress', 'drafted_pending_counsel', 'approved'];
export const CONCLUSIONS = ['proceed', 'proceed_with_measures', 'stop'];
export const BEGIN = '<!-- BEGIN GENERATED:tia-tracker -->';
export const END = '<!-- END GENERATED:tia-tracker -->';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isTodo = (v) => typeof v !== 'string' || v.trim() === '' || /^TODO\(/i.test(v.trim());
const STR = String.raw`'((?:[^'\\]|\\.)*)'`;
const ROW_RE = new RegExp(String.raw`^\s*\{\s*name:\s*${STR}\s*,\s*purpose:\s*${STR}\s*,\s*location:\s*${STR}`);
const ROW_START_RE = /^\s*\{\s*name:/;
const unescape = (s) => s.replace(/\\(.)/g, '$1');

/** Reads { name, location } for every processor row of src/lib/subprocessors.ts. Fails loudly on a row it cannot parse. */
export function parseSubprocessors(source) {
  const rows = [];
  let starts = 0;
  for (const line of source.split(/\r?\n/)) {
    if (ROW_START_RE.test(line)) starts += 1;
    const m = ROW_RE.exec(line);
    if (m) rows.push({ name: unescape(m[1]), location: unescape(m[3]) });
  }
  if (starts !== rows.length) {
    throw new Error(`subprocessors.ts: ${starts} processor rows found but only ${rows.length} parsed. Keep each processor on one line as { name, purpose, location, dataTypes } with single-quoted strings, or update ROW_RE.`);
  }
  return rows;
}

/** Returns a list of problems (empty = valid). `fileExists(relPath)` is injected so tests need no disk. */
export function validateTracker(tracker, processors, fileExists) {
  const problems = [];
  if (!tracker || typeof tracker !== 'object' || tracker.schema !== 1) return ['tracker.json: "schema" must be 1'];
  if (!Array.isArray(tracker.entries)) return ['tracker.json: "entries" must be an array'];
  const names = new Set(processors.map((p) => p.name));
  const seen = new Set();
  for (const [i, e] of tracker.entries.entries()) {
    const id = `entries[${i}] (${e && e.processor})`;
    if (!e || typeof e.processor !== 'string') { problems.push(`${id}: "processor" is required`); continue; }
    if (!names.has(e.processor)) problems.push(`${id}: not on the public sub-processor list (src/lib/subprocessors.ts); the name must match exactly`);
    if (seen.has(e.processor)) problems.push(`${id}: duplicate entry`);
    seen.add(e.processor);
    if (!STATUSES.includes(e.status)) problems.push(`${id}: status must be one of ${STATUSES.join(', ')}`);
    if (e.tia != null && !fileExists(e.tia)) problems.push(`${id}: tia file "${e.tia}" does not exist`);
    if (e.status !== 'not_started' && e.tia == null) problems.push(`${id}: status "${e.status}" needs a "tia" file`);
    if (e.conclusion != null && !isTodo(e.conclusion) && !CONCLUSIONS.includes(e.conclusion)) {
      problems.push(`${id}: conclusion must be null, a TODO(counsel) marker, or one of ${CONCLUSIONS.join(', ')}`);
    }
    if (e.status !== 'approved' && e.conclusion != null && CONCLUSIONS.includes(e.conclusion)) {
      problems.push(`${id}: a real conclusion is only allowed when status is "approved"`);
    }
    if (e.status === 'approved') {
      if (isTodo(e.reviewer)) problems.push(`${id}: approved needs a named reviewer`);
      if (!DATE_RE.test(e.reviewDate ?? '')) problems.push(`${id}: approved needs reviewDate (YYYY-MM-DD)`);
      if (!DATE_RE.test(e.nextReview ?? '')) problems.push(`${id}: approved needs nextReview (YYYY-MM-DD)`);
      else if (DATE_RE.test(e.reviewDate ?? '') && e.nextReview <= e.reviewDate) problems.push(`${id}: nextReview must be after reviewDate`);
      if (isTodo(e.counselRef)) problems.push(`${id}: approved needs a counselRef`);
      if (isTodo(e.mechanism)) problems.push(`${id}: approved needs the transfer mechanism`);
      if (!CONCLUSIONS.includes(e.conclusion)) problems.push(`${id}: approved needs a conclusion (${CONCLUSIONS.join(' | ')})`);
    }
  }
  return problems;
}

const cell = (v) => String(v ?? '—').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

export function renderTable(processors, tracker) {
  const by = new Map(tracker.entries.map((e) => [e.processor, e]));
  const lines = [
    '| Processor | Listed location | Status | TIA | Mechanism | Conclusion | Next review |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const p of processors) {
    const e = by.get(p.name);
    const status = e?.status ?? 'not_started';
    counts[status] += 1;
    lines.push(`| ${cell(p.name)} | ${cell(p.location)} | ${status} | ${e?.tia ? `\`${e.tia}\`` : '—'} | ${cell(e?.mechanism)} | ${cell(e?.conclusion)} | ${cell(e?.nextReview)} |`);
  }
  const summary = `${processors.length} listed: ${STATUSES.map((s) => `${counts[s]} ${s}`).join(', ')}.`;
  return `${summary}\n\n${lines.join('\n')}`;
}

export function applyBlock(readme, table) {
  const a = readme.indexOf(BEGIN);
  const b = readme.indexOf(END);
  if (a === -1 || b === -1 || b < a) throw new Error(`README.md is missing the ${BEGIN} / ${END} markers`);
  return `${readme.slice(0, a + BEGIN.length)}\n${table}\n${readme.slice(b)}`;
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const read = (p) => readFileSync(join(root, p), 'utf8');
  const processors = parseSubprocessors(read('src/lib/subprocessors.ts'));
  const tracker = JSON.parse(read('docs/compliance/tia/tracker.json'));
  const problems = validateTracker(tracker, processors, (p) => existsSync(join(root, p)));
  if (problems.length) {
    console.error(`TIA tracker: ${problems.length} problem(s)\n - ${problems.join('\n - ')}`);
    process.exit(1);
  }
  const table = renderTable(processors, tracker);
  const readmePath = join(root, 'docs/compliance/tia/README.md');
  const next = applyBlock(readFileSync(readmePath, 'utf8'), table);
  if (process.argv.includes('--write')) {
    writeFileSync(readmePath, next);
    console.log('TIA tracker table written to docs/compliance/tia/README.md');
  } else if (process.argv.includes('--check')) {
    if (next !== readFileSync(readmePath, 'utf8')) {
      console.error('TIA tracker table is stale. Run: npm run tia:write');
      process.exit(1);
    }
    console.log(`TIA tracker OK. ${table.split('\n')[0]}`);
  } else {
    console.log(table);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
