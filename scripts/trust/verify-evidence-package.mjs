#!/usr/bin/env node
// Standalone verifier for a Vireek auditor evidence package (evidence-package-v1). Node 18+, no dependencies.
// Usage: node scripts/trust/verify-evidence-package.mjs <package.json>
// Exit code 0 = all checks pass, 1 = a check failed, 2 = usage / unreadable file.
// What it proves: the rows are unchanged since export, ordered, gap-free and linked by hash. What it cannot prove: that the
// hashes cover the original evidence (rows are de-identified) or that the recorded events really happened. See manifest.limits.

import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

function canonicalJson(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalJson(v[k])}`).join(',')}}`;
}

export function verify(pkg) {
  const problems = [];
  const m = pkg?.manifest, rows = pkg?.rows;
  if (!m || !Array.isArray(rows)) return ['malformed package'];
  if (m.package_version !== 'evidence-package-v1') problems.push(`unknown package_version ${m.package_version}`);
  if (m.row_count !== rows.length) problems.push('row_count does not match rows');
  if (createHash('sha256').update(canonicalJson(rows)).digest('hex') !== m.rows_sha256) problems.push('rows_sha256 mismatch: rows were changed after export');
  if (rows.length) {
    if (rows[0].seq !== m.first_seq || rows[rows.length - 1].seq !== m.last_seq) problems.push('first_seq/last_seq mismatch');
    if (rows[0].prev_hash !== m.first_prev_hash) problems.push('first_prev_hash mismatch');
    if (rows[rows.length - 1].hash !== m.head_hash) problems.push('head_hash mismatch');
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].seq !== rows[i - 1].seq + 1) { problems.push(`gap before seq ${rows[i].seq}`); break; }
      if (rows[i].prev_hash !== rows[i - 1].hash) { problems.push(`broken link at seq ${rows[i].seq}`); break; }
    }
  } else if (m.first_seq !== null || m.head_hash !== null) problems.push('empty package with non-empty manifest');
  if (!m.chain_attestation?.ok) problems.push('Vireek chain attestation is not ok');
  return problems;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href;
if (isMain) {
  const file = process.argv[2];
  if (!file) { console.error('usage: node scripts/trust/verify-evidence-package.mjs <package.json>'); process.exit(2); }
  let pkg;
  try { pkg = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.error(`cannot read ${file}: ${e.message}`); process.exit(2); }
  const problems = verify(pkg);
  if (problems.length) { console.error('FAILED'); for (const p of problems) console.error(` - ${p}`); process.exit(1); }
  console.log(`PASSED: ${pkg.rows.length} rows, seq ${pkg.manifest.first_seq}..${pkg.manifest.last_seq}, head ${String(pkg.manifest.head_hash).slice(0, 12)}…`);
  console.log('Not verified by this script: original-evidence hashes (rows are de-identified) and the underlying events. See manifest.limits.');
}
