#!/usr/bin/env node
// scripts/partners/stale-check.mjs   (npm run partners:stale-check)
//
// Flags rows of docs/partner-status.md whose "Last verified" date is more than 60 days old, plus rows nobody has
// verified yet, rows with an unreadable or future date, and rows whose "Next action date" has passed.
// It reads the table only. It never edits the file and never judges whether a state or claim about a partner is true:
// a human owner re-checks the partner's own programme page or contact and then updates the date.
//
//   node scripts/partners/stale-check.mjs [--file docs/partner-status.md] [--now YYYY-MM-DD] [--max-days 60] [--strict] [--json]
//
// Exit codes: 0 = ran (default: problems are listed but do not fail) · 1 = problems found AND --strict · 2 = the table
// could not be read (file missing, required column missing, no rows). Dates are UTC calendar days, YYYY-MM-DD only.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_FILE = 'docs/partner-status.md';
export const DEFAULT_MAX_DAYS = 60;
export const REQUIRED_COLUMNS = ['platform', 'owner', 'last verified', 'next action date'];

const DAY = 864e5;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const stripMd = (s) => s.replace(/[*_`]/g, '').trim();
const isoDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const dayMs = (s) => Date.parse(`${s}T00:00:00Z`);
/** Placeholders that mean "nobody has filled this in": empty, dash, TBD, N/A, TODO(...). */
export const isPlaceholder = (s) => /^(?:|-|—|–|tbd|n\/?a|todo(?:\(.*\))?.*)$/i.test(stripMd(s));

/** Split one table line on unescaped pipes. */
function splitRow(line) {
  const t = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') { cur += '|'; i++; } else if (t[i] === '|') { cells.push(cur.trim()); cur = ''; } else cur += t[i];
  }
  cells.push(cur.trim());
  return cells;
}

/**
 * Find the status table (the first table whose header has every required column) and return its rows.
 * @returns {{ rows: { line: number, platform: string, owner: string, lastVerified: string, nextAction: string }[], errors: string[] }}
 */
export function parseTable(markdown) {
  const lines = String(markdown).replace(/\r\n?/g, '\n').split('\n');
  let fence = false;
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) { fence = !fence; continue; }
    if (fence || !lines[i].includes('|') || !/^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? '')) continue;
    const header = splitRow(lines[i]).map((h) => stripMd(h).toLowerCase());
    const idx = Object.fromEntries(REQUIRED_COLUMNS.map((c) => [c, header.indexOf(c)]));
    if (REQUIRED_COLUMNS.some((c) => idx[c] === -1)) continue;
    const rows = [];
    for (let j = i + 2; j < lines.length && /^\s*\|/.test(lines[j]); j++) {
      const cells = splitRow(lines[j]);
      rows.push({
        line: j + 1,
        platform: stripMd(cells[idx.platform] ?? ''),
        owner: stripMd(cells[idx.owner] ?? ''),
        lastVerified: stripMd(cells[idx['last verified']] ?? ''),
        nextAction: stripMd(cells[idx['next action date']] ?? ''),
      });
    }
    return rows.length ? { rows, errors: [] } : { rows: [], errors: ['the status table has a header but no rows'] };
  }
  return { rows: [], errors: [`no table with the columns: ${REQUIRED_COLUMNS.join(', ')} (header names are case-insensitive)`] };
}

/**
 * problems (listed, fail only with --strict): never-verified · invalid-date · future-date · stale · next-action-invalid · next-action-overdue
 * notes (informational): owner-unassigned · next-action-unset
 * @returns {{ platform: string, line: number, problems: {code: string, message: string}[], notes: {code: string, message: string}[], ageDays: number|null }[]}
 */
export function evaluateRows(rows, now = new Date(), maxDays = DEFAULT_MAX_DAYS) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return rows.map((r) => {
    const problems = [];
    const notes = [];
    let ageDays = null;

    if (isPlaceholder(r.lastVerified)) problems.push({ code: 'never-verified', message: 'Last verified is empty or a placeholder: nobody has confirmed this row yet' });
    else if (!isoDate(r.lastVerified)) problems.push({ code: 'invalid-date', message: `Last verified "${r.lastVerified}" is not a real YYYY-MM-DD date` });
    else {
      ageDays = Math.floor((today - dayMs(r.lastVerified)) / DAY);
      if (ageDays < 0) problems.push({ code: 'future-date', message: `Last verified ${r.lastVerified} is in the future` });
      else if (ageDays > maxDays) problems.push({ code: 'stale', message: `Last verified ${r.lastVerified} is ${ageDays} days ago (limit ${maxDays})` });
    }

    if (isPlaceholder(r.nextAction)) notes.push({ code: 'next-action-unset', message: 'no Next action date' });
    else if (!isoDate(r.nextAction)) problems.push({ code: 'next-action-invalid', message: `Next action date "${r.nextAction}" is not a real YYYY-MM-DD date` });
    else if (dayMs(r.nextAction) < today) problems.push({ code: 'next-action-overdue', message: `Next action date ${r.nextAction} has passed` });

    if (isPlaceholder(r.owner)) notes.push({ code: 'owner-unassigned', message: 'no owner named' });
    return { platform: r.platform, line: r.line, problems, notes, ageDays };
  });
}

function parseArgs(argv) {
  const a = { file: DEFAULT_FILE, now: new Date(), maxDays: DEFAULT_MAX_DAYS, strict: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--file') a.file = argv[++i];
    else if (k === '--now') {
      const v = argv[++i];
      if (!isoDate(v ?? '')) throw new Error('--now needs a real YYYY-MM-DD date');
      a.now = new Date(`${v}T00:00:00Z`);
    } else if (k === '--max-days') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) throw new Error('--max-days needs a positive integer');
      a.maxDays = n;
    } else if (k === '--strict') a.strict = true;
    else if (k === '--json') a.json = true;
    else throw new Error(`unknown argument: ${k}`);
  }
  if (!a.file) throw new Error('--file needs a path');
  return a;
}

export function main(argv = process.argv.slice(2), root = ROOT) {
  let args;
  try { args = parseArgs(argv); } catch (e) { console.error(`[partners:stale-check] ${e.message}`); return 2; }
  const abs = path.isAbsolute(args.file) ? args.file : path.join(root, args.file);
  if (!existsSync(abs)) { console.error(`[partners:stale-check] ${args.file} not found`); return 2; }
  const { rows, errors } = parseTable(readFileSync(abs, 'utf8'));
  if (errors.length) { console.error(`[partners:stale-check] ${args.file}: ${errors.join('; ')}`); return 2; }

  const results = evaluateRows(rows, args.now, args.maxDays);
  const flagged = results.filter((r) => r.problems.length);
  if (args.json) {
    console.log(JSON.stringify({ file: args.file, maxDays: args.maxDays, rows: results.length, flagged: flagged.length, results }, null, 2));
  } else {
    for (const r of results) {
      for (const p of r.problems) {
        console.log(`STALE?    ${args.file}:${r.line}  ${r.platform}  [${p.code}] ${p.message}`);
        if (process.env.GITHUB_ACTIONS) console.log(`::warning file=${args.file},line=${r.line}::${r.platform}: ${p.message}`);
      }
    }
    const unowned = results.filter((r) => r.notes.some((n) => n.code === 'owner-unassigned')).length;
    const noNext = results.filter((r) => r.notes.some((n) => n.code === 'next-action-unset')).length;
    console.log(`[partners:stale-check] ${results.length} row(s) · ${flagged.length} flagged (limit ${args.maxDays} days) · ${unowned} without an owner · ${noNext} without a next action date${args.strict ? '' : ' · not failing (use --strict to fail)'}`);
  }
  return args.strict && flagged.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main());
