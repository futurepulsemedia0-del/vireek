#!/usr/bin/env node
// npm run brand:owners — checks the ownership table in BRAND_GOVERNANCE.md (section 1).
//   BRAND_OWNERS_ENFORCED=true  -> FAIL if any `_assign_` remains, or if a role has no distinct backup.
//   anything else               -> report only, exit 0 (so CI stays green until owners are named).
// Usage: node scripts/brand-audit/check-owners.mjs [path-to-governance.md]
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PLACEHOLDER = '_assign_';

const norm = (s) => s.replace(/[`*_]/g, '').trim().toLowerCase();
const cells = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

/** Returns { problems: string[], rows: {role, owner, backup}[] } */
export function checkOwners(markdown) {
  const problems = [];
  const lines = markdown.split(/\r?\n/);

  // 1) Any placeholder anywhere in the file.
  lines.forEach((l, i) => { if (l.includes(PLACEHOLDER)) problems.push(`line ${i + 1}: placeholder "${PLACEHOLDER}" remains`); });

  // 2) Structure of the ownership table: needs Role, Owner and Backup columns, and a distinct backup per role.
  const head = lines.findIndex((l) => /^\|/.test(l) && /\brole\b/i.test(l) && /\bowner\b/i.test(l));
  const rows = [];
  if (head === -1) {
    problems.push('ownership table (header with Role / Owner / Backup) not found');
    return { problems, rows };
  }
  const h = cells(lines[head]).map(norm);
  const iRole = h.indexOf('role'), iOwner = h.indexOf('owner'), iBackup = h.findIndex((c) => c.startsWith('backup'));
  if (iBackup === -1) problems.push('ownership table has no "Backup" column');
  for (let i = head + 2; i < lines.length && /^\|/.test(lines[i]); i++) {
    const c = cells(lines[i]);
    if (c.length !== h.length) { problems.push(`table row ${i + 1}: ${c.length} cells, header has ${h.length}`); continue; }
    const row = { role: c[iRole] ?? '', owner: c[iOwner] ?? '', backup: iBackup === -1 ? '' : c[iBackup] ?? '' };
    rows.push(row);
    if (iBackup === -1) continue;
    const o = norm(row.owner), b = norm(row.backup);
    if (!o) problems.push(`role "${row.role}": owner is empty`);
    if (!b) problems.push(`role "${row.role}": backup is empty`);
    else if (o && o === b) problems.push(`role "${row.role}": backup must be a different person from the owner`);
  }
  if (!rows.length) problems.push('ownership table has no rows');
  return { problems, rows };
}

function main() {
  const file = path.resolve(ROOT, process.argv[2] ?? 'BRAND_GOVERNANCE.md');
  const enforced = String(process.env.BRAND_OWNERS_ENFORCED ?? '').trim().toLowerCase() === 'true';
  const { problems, rows } = checkOwners(readFileSync(file, 'utf8'));
  const rel = path.relative(ROOT, file);
  if (!problems.length) { console.log(`✔ ${rel}: ${rows.length} roles, every owner and backup named.`); return; }
  const label = enforced ? '✖' : '⚠';
  console.log(`${label} ${rel}: ${problems.length} ownership problem(s)`);
  problems.forEach((p) => console.log(`  - ${p}`));
  if (enforced) { console.error('BRAND_OWNERS_ENFORCED=true: name every owner and a distinct backup.'); process.exit(1); }
  console.log('Not enforced (set BRAND_OWNERS_ENFORCED=true to fail on these).');
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
