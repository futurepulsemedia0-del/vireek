#!/usr/bin/env node
// Builds src/lib/routeAudit/data.json from the real source tree. `--check` fails on drift.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const OUT = 'src/lib/routeAudit/data.json';
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []);
const files = new Map(walk('src').map((f) => [f.replaceAll('\\', '/'), readFileSync(f, 'utf8')]));
const app = files.get('src/App.tsx');
const tests = [...files].filter(([f]) => /\.(test|spec)\./.test(f)).map(([, t]) => t).join('\n');
const NAV = ['src/components/DashboardNav.tsx', 'src/components/CommandPalette.tsx', 'src/lib/settings/registry.ts'];
const [nav, palette, settings] = NAV.map((f) => files.get(f) ?? '');

const imports = new Map();
for (const m of app.matchAll(/const\s+(\w+)\s*=\s*lazy\w*\(\s*\(\)\s*=>\s*import\(\s*['"]([^'"]+)/g)) imports.set(m[1], m[2]);
for (const m of app.matchAll(/^import\s*\{?([^}'"]+)\}?\s*from\s*['"]([^'"]+)/gm))
  for (const n of m[1].match(/\w+/g) ?? []) imports.set(n, m[2]);

function resolveFile(spec) {
  if (!spec?.startsWith('@/') && !spec?.startsWith('.')) return null;
  const base = spec.startsWith('@/') ? join('src', spec.slice(2)) : join(dirname('src/App.tsx'), spec);
  return ['.tsx', '.ts', '/index.tsx', '/index.ts'].map((s) => (base + s).replaceAll('\\', '/')).find(existsSync) ?? null;
}
function* routeTags(src) {
  for (const m of src.matchAll(/<Route\b/g)) {
    let depth = 0;
    for (let i = m.index + 6; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') depth--;
      else if (src[i] === '>' && depth === 0) { yield src.slice(m.index, i); break; }
    }
  }
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const routes = new Map();
for (const tag of routeTags(app)) {
  const path = tag.match(/\bpath=\{?["']([^"']+)/)?.[1];
  if (!path || !(path === '/dashboard' || path.startsWith('/dashboard/'))) continue;
  const redirect = tag.includes('<Navigate');
  const names = [...tag.matchAll(/<([A-Z]\w*)/g)].map((m) => m[1]).filter((n) => resolveFile(imports.get(n)));
  const component = names.at(-1) ?? '';
  const file = resolveFile(imports.get(component));
  const code = file ? files.get(file) ?? '' : '';
  const q = new RegExp(`['"\`]${esc(path)}['"\`?#]`, 'g');
  let refs = 0;
  for (const [f, t] of files) if (f !== 'src/App.tsx' && f !== OUT && !/\.(test|spec)\./.test(f) && !NAV.includes(f)) refs += t.match(q)?.length ?? 0;
  const has = (t) => t.search(q) !== -1;
  routes.set(path, {
    path, component: redirect ? '' : component, redirect,
    area: path.split('/')[2] ?? 'overview',
    lines: redirect || !code ? 0 : code.split('\n').length,
    inNav: has(nav), inSearch: has(palette) || has(settings), refs,
    tested: !!component && new RegExp(`\\b${component}\\b`).test(tests),
    i18n: /useTranslation|useLocale|\bt\(/.test(code),
  });
}
const json = JSON.stringify([...routes.values()].sort((a, b) => a.path.localeCompare(b.path)), null, 1) + '\n';
if (process.argv.includes('--check')) {
  if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== json) { console.error(`${OUT} is stale: node scripts/gen-route-audit.mjs`); process.exit(1); }
} else writeFileSync(resolve(OUT), json);
console.log(`route-audit: ${routes.size} dashboard routes`);
