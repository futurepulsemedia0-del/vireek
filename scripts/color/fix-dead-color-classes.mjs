// Replaces Tailwind classes that DO NOT EXIST in this repo's theme (brand-500, brand-600, error-500) with the
// real palette tokens (families: accent, cta, success, danger, warning, info — scripts/color/palette.mjs).
//   node scripts/color/fix-dead-color-classes.mjs           # dry run (default)
//   node scripts/color/fix-dead-color-classes.mjs --write   # applies the edits
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';

const ROOT = process.cwd();
const SRC = join(ROOT, 'src');
const WRITE = process.argv.includes('--write');
const SKIP = /(tokens\.generated|\.test\.|\.spec\.|\.stories\.)/;

const RULES = [
  { id: 'bg-error-500/25 text-error-500 -> solid danger (a 25% tint cannot reach 4.5:1 in both themes)', re: /bg-error-500\/25 text-error-500/g, to: 'bg-danger text-on-danger' },
  { id: 'bg-error-500 + text-white', re: /bg-error-500 text-white/g, to: 'bg-danger text-on-danger' },
  { id: 'bg-brand-500 … text-white', re: /bg-brand-500([^'"`\n]*?)\btext-white\b/g, to: 'bg-accent$1text-on-accent' },
  { id: 'text-white … bg-brand-500', re: /\btext-white\b([^'"`\n]*?)bg-brand-500/g, to: 'text-on-accent$1bg-accent' },
  { id: '*-error-500 -> *-danger', re: /\b(bg|text|border|ring|divide|outline|fill|stroke)-error-500\b/g, to: '$1-danger' },
  { id: 'text-brand-600 -> text-accent', re: /\btext-brand-600\b/g, to: 'text-accent' },
  { id: '*-brand-500 -> *-accent', re: /\b(bg|border|ring|outline)-brand-500\b/g, to: '$1-accent' },
];

const counts = new Map(RULES.map((r) => [r.id, 0]));
const touched = [];
(function walk(dir) {
  for (const e of readdirSync(dir)) {
    const full = join(dir, e);
    if (statSync(full).isDirectory()) { if (e !== 'node_modules') walk(full); continue; }
    if (!['.ts', '.tsx'].includes(extname(e)) || SKIP.test(full)) continue;
    let text = readFileSync(full, 'utf8');
    const before = text;
    for (const r of RULES) text = text.replace(r.re, (...a) => { counts.set(r.id, counts.get(r.id) + 1); return r.to.replace(/\$(\d)/g, (_, n) => a[Number(n)] ?? ''); });
    if (text !== before) { touched.push(relative(ROOT, full).split(sep).join('/')); if (WRITE) writeFileSync(full, text); }
  }
})(SRC);

for (const [id, n] of counts) console.log(String(n).padStart(4), id);
console.log(`${touched.length} file(s) ${WRITE ? 'rewritten' : 'would change (dry run — pass --write)'}`);
