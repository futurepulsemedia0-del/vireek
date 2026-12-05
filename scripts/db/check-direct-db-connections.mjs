#!/usr/bin/env node
// scripts/db/check-direct-db-connections.mjs
//
// Ratchet for docs/runbooks/db-scaling.md. Edge functions reach Postgres through supabase-js (PostgREST over HTTPS),
// so they hold no Postgres connection of their own. The only code that may open a raw Postgres connection is listed
// in ALLOWED below, each with the pooling rules that make it safe. Anything new fails CI until it is reviewed
// against the runbook (pool mode, `prepare: false`, max connections, session state).
//
//   node scripts/db/check-direct-db-connections.mjs          exit 1 on a violation, 0 otherwise
//   node scripts/db/check-direct-db-connections.mjs --json   machine-readable result

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCAN_ROOT = 'supabase/functions';

/** Signals that a file talks to Postgres directly (not through supabase-js). */
export const DIRECT_PATTERNS = Object.freeze([
  /npm:postgres(?:@|["'/])/, /deno\.land\/x\/postgres/, /npm:pg(?:@|["'/])/, /from\s+["']pg["']/, /\bSUPABASE_DB_URL\b/, /\bpostgres(?:ql)?:\/\//,
]);

/**
 * path -> why it is allowed and what it must keep doing.
 * `must` are regexes that have to stay in the file (they encode the pooling contract of that caller).
 */
export const ALLOWED = Object.freeze({
  'supabase/functions/dr-restore-drill/index.ts': {
    why: 'restore drill: one short-lived DB session creating/dropping a scratch schema; use the DIRECT or session-mode URL, not the transaction pooler',
    must: [/postgres\(\s*dbUrl\s*,\s*\{\s*max:\s*1\b/],
  },
  'supabase/functions/_shared/data-platform/adapters/postgres.ts': {
    why: 'connects to a CUSTOMER-supplied external database (not ours); must stay prepare:false so it also works behind poolers',
    must: [/prepare:\s*false/],
  },
});

/** @param {Record<string,string>} files path (posix, repo-relative) -> source text. Pure, used by the test. */
export function analyze(files, allowed = ALLOWED) {
  const violations = [], notes = [];
  for (const [path, src] of Object.entries(files)) {
    if (/\.test\.[cm]?[jt]s$/.test(path)) continue;
    const hit = DIRECT_PATTERNS.find((re) => re.test(src));
    if (!hit) continue;
    const rule = allowed[path];
    if (!rule) { violations.push({ path, problem: `direct Postgres access (${hit}) is not on the allow-list; review it against docs/runbooks/db-scaling.md, then add it to ALLOWED with its pooling contract` }); continue; }
    for (const re of rule.must) if (!re.test(src)) violations.push({ path, problem: `allowed file lost its pooling contract: ${re}` });
  }
  for (const path of Object.keys(allowed)) if (!(path in files)) notes.push(`stale allow-list entry (file not found): ${path}`);
  return { violations, notes };
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) { if (name !== 'node_modules') walk(p, out); } else if (/\.[cm]?ts$/.test(name)) out.push(p);
  }
  return out;
}

export function loadFiles(root = ROOT) {
  const files = {};
  for (const abs of walk(join(root, SCAN_ROOT))) files[relative(root, abs).split('\\').join('/')] = readFileSync(abs, 'utf8');
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = loadFiles();
  const res = analyze(files);
  if (process.argv.includes('--json')) console.log(JSON.stringify({ scanned: Object.keys(files).length, ...res }, null, 2));
  else {
    console.log(`scanned ${Object.keys(files).length} files under ${SCAN_ROOT}`);
    for (const n of res.notes) console.log(`note: ${n}`);
    for (const v of res.violations) console.error(`::error file=${v.path}::${v.problem}`);
    console.log(res.violations.length ? `FAILED: ${res.violations.length} violation(s)` : 'OK: only allow-listed direct Postgres users found');
  }
  process.exit(res.violations.length ? 1 : 0);
}
