#!/usr/bin/env node
// Generates pseudo locales from the base locale: `pseudo` (+40% length, accented) and `pseudo-rtl` (Arabic-script letters, RLE-wrapped).
// Usage: node scripts/pseudo-locale.mjs <localesDir> [--base en]   (layout: <dir>/<lang>/<ns>.json  or  <dir>/<lang>.json)
import fs from 'node:fs'; import path from 'node:path';
const a = process.argv.slice(2); const dir = path.resolve(a[0] || 'public/locales'); const base = a.includes('--base') ? a[a.indexOf('--base') + 1] : 'en';
const ACC = { a: 'á', e: 'é', i: 'í', o: 'ö', u: 'ü', A: 'Å', E: 'É', I: 'Î', O: 'Ø', U: 'Ü', c: 'ç', n: 'ñ', y: 'ý' };
const AR = (ch) => { const c = ch.toLowerCase().charCodeAt(0) - 97; return String.fromCharCode(0x0628 + (c % 28)); };
const KEEP = /(\{\{[^}]+\}\}|\{[^}]+\}|%\d*\$?[sd]|<\/?[\w\s=".-]+>|\$t\([^)]*\))/g; // placeholders and tags are never altered
export const pseudo = (s, rtl) => { const parts = s.split(KEEP); const out = parts.map((p, i) => (i % 2 ? p : [...p].map((c) => (rtl ? (/[A-Za-z]/.test(c) ? AR(c) : c) : ACC[c] || c)).join(''))).join(''); const pad = '~'.repeat(Math.ceil(s.replace(KEEP, '').length * 0.4)); return rtl ? '\u202B' + out + pad + '\u202C' : '[' + out + pad + ']'; };
const mapObj = (o, rtl) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? pseudo(v, rtl) : Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? pseudo(x, rtl) : x)) : v && typeof v === 'object' ? mapObj(v, rtl) : v]));
const bDir = path.join(dir, base); let n = 0;
for (const [lang, rtl] of [['pseudo', false], ['pseudo-rtl', true]]) {
  if (fs.existsSync(bDir) && fs.statSync(bDir).isDirectory()) { fs.mkdirSync(path.join(dir, lang), { recursive: true }); for (const f of fs.readdirSync(bDir).filter((x) => x.endsWith('.json'))) { fs.writeFileSync(path.join(dir, lang, f), JSON.stringify(mapObj(JSON.parse(fs.readFileSync(path.join(bDir, f), 'utf8')), rtl), null, 2)); n++; } }
  else if (fs.existsSync(path.join(dir, base + '.json'))) { fs.writeFileSync(path.join(dir, lang + '.json'), JSON.stringify(mapObj(JSON.parse(fs.readFileSync(path.join(dir, base + '.json'), 'utf8')), rtl), null, 2)); n++; }
  else { console.error('base locale not found in ' + dir); process.exit(2); }
}
console.log(`pseudo locales written: ${n} files. Run the app with lng=pseudo / pseudo-rtl (dir=rtl) and run visual/overflow tests.`);
