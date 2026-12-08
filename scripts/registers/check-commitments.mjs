#!/usr/bin/env node
// scripts/registers/check-commitments.mjs
//
// Validates docs/registers/commitments.json and fails when a customer contract file that mentions
// SLA / DPA / data residency has no real (non-example) entry covering it.
//
//   node scripts/registers/check-commitments.mjs                 default: register docs/registers/commitments.json, contracts docs/registers/contracts/
//   node scripts/registers/check-commitments.mjs --dir <path>    scan another folder of contract files (.md .txt .json)
//   node scripts/registers/check-commitments.mjs --register <p>  use another register file
//   node scripts/registers/check-commitments.mjs --today 2027-01-01
//   node scripts/registers/check-commitments.mjs --json          machine-readable result
//
// Exit 0 = register valid and every mentioning contract covered. Exit 1 = otherwise. Exit 2 = usage / unreadable input.
// An empty or missing contracts folder passes and says so: it proves nothing about contracts stored elsewhere.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateRegister, evaluateCoverage, normPath } from './commitments-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCANNED_EXTS = new Set(['.md', '.txt', '.json']);
const SKIP_NAMES = new Set(['README.md', '.gitkeep']);

function arg(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? null : process.argv[i + 1] ?? '';
}
const has = (name) => process.argv.includes(name);

function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      const full = join(d, name);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else if (!SKIP_NAMES.has(name) && SCANNED_EXTS.has(name.slice(name.lastIndexOf('.')).toLowerCase())) out.push(full);
    }
  };
  walk(dir);
  return out;
}

function main() {
  const registerPath = resolve(ROOT, arg('--register') || 'docs/registers/commitments.json');
  const contractsDir = resolve(ROOT, arg('--dir') || 'docs/registers/contracts');
  const todayArg = arg('--today');
  if (todayArg !== null && !/^\d{4}-\d{2}-\d{2}$/.test(todayArg)) { console.error('--today needs YYYY-MM-DD'); return 2; }
  const now = todayArg ? new Date(`${todayArg}T00:00:00Z`) : new Date();

  let reg;
  try { reg = JSON.parse(readFileSync(registerPath, 'utf8')); } catch (e) { console.error(`Cannot read register ${relative(ROOT, registerPath)}: ${e.message}`); return 2; }

  const { errors, warnings } = validateRegister(reg, now);

  let files = [];
  let dirNote = null;
  if (!existsSync(contractsDir)) dirNote = `contracts folder ${relative(ROOT, contractsDir)} does not exist: 0 contract files scanned`;
  else {
    files = listFiles(contractsDir).map((full) => ({ path: normPath(relative(contractsDir, full)), text: readFileSync(full, 'utf8') }));
    if (!files.length) dirNote = `contracts folder ${relative(ROOT, contractsDir)} has no contract files: 0 scanned`;
  }
  if (dirNote) warnings.push(dirNote);

  const cov = errors.length ? { violations: [], covered: [], skipped: [], danglingEntries: [] } : evaluateCoverage(files, reg);
  for (const id of cov.danglingEntries) warnings.push(`entry "${id}" lists contractFiles that are not in the scanned folder (typo, or the document is stored elsewhere)`);

  const failed = errors.length > 0 || cov.violations.length > 0;
  if (has('--json')) {
    console.log(JSON.stringify({ ok: !failed, errors, warnings, violations: cov.violations, covered: cov.covered, scanned: files.length, skippedNoMention: cov.skipped }, null, 2));
    return failed ? 1 : 0;
  }
  for (const e of errors) console.error(`ERROR  ${e}`);
  for (const v of cov.violations) console.error(`FAIL   [${v.code}] ${v.message}`);
  for (const w of warnings) console.warn(`WARN   ${w}`);
  if (failed) {
    console.error(`\ncommitments check FAILED: ${errors.length} register error(s), ${cov.violations.length} uncovered contract(s).`);
    console.error('Fix: transcribe the commitment from the SIGNED document into docs/registers/commitments.json (see docs/registers/README.md). Never invent terms.');
    return 1;
  }
  const real = (reg.commitments || []).filter((e) => e.example !== true).length;
  console.log(`commitments check OK: ${real} real entr${real === 1 ? 'y' : 'ies'}, ${files.length} contract file(s) scanned, ${cov.covered.length} covered, ${cov.skipped.length} without SLA/DPA/residency mentions.`);
  return 0;
}

process.exit(main());
