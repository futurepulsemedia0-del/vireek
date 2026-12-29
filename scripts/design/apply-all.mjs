// Applies every pending edit. Safe to run again: finished edits are skipped.
//   node scripts/design/apply-all.mjs            check only, writes nothing
//   node scripts/design/apply-all.mjs --write    apply
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const write = process.argv.includes('--write');
const problems = [];

/** done(src) → already applied. apply(src, eol) → new source, or null when the anchor does not match. */
function edit(file, name, done, apply) {
  const label = `${file} (${name})`;
  if (!existsSync(file)) return problems.push(`${label}: فایل پیدا نشد`);
  const src = readFileSync(file, 'utf8');
  if (done(src)) return console.log(`از قبل درست است: ${label}`);
  const out = apply(src, src.includes('\r\n') ? '\r\n' : '\n');
  if (out === null || out === src) return problems.push(`${label}: الگو پیدا نشد، دست‌نخورده ماند`);
  if (write) writeFileSync(file, out);
  console.log(`${write ? 'اعمال شد' : 'آماده'}: ${label}`);
}

/** The pattern must match exactly once. */
const once = (re, to) => (src, eol) => {
  const all = src.match(new RegExp(re.source, `${re.flags.replace('g', '')}g`));
  return all?.length === 1 ? src.replace(re, (...m) => to(m, eol)) : null;
};

// Cookie policy: a half-finished manual edit. Take the version from before it; the codemod below redoes it properly.
const cookie = 'src/components/sections/CookiePolicyContent.tsx';
edit(cookie, 'ویرایش دستی نیمه‌کاره', (s) => !(s.includes('</aside>') && !s.includes('<aside')), () => {
  const git = spawnSync('git', ['show', `589fc8c34^:${cookie}`], { encoding: 'utf8' });
  return git.status === 0 ? git.stdout : null;
});

edit('src/App.tsx', 'تگ MarketplaceHostGate', (s) => !s.includes('<MarketplaceHostGate>') || s.includes('</MarketplaceHostGate>'),
  once(/^([ \t]*)<\/TrustHostGate>/m, (m, eol) => `${m[1]}   </MarketplaceHostGate>${eol}${m[0]}`));

// Leftover half of the old JobCard function; the card now comes from components/jobs/board.
edit('src/pages/JobsPage.tsx', 'باقی‌ماندهٔ JobCard قدیمی', (s) => !/\/\/ JOB CARD \(Board\)\r?\n\/\/ =+\r?\n[ \t]*\)\}/.test(s),
  once(/^\/\/ =+\r?\n\/\/ JOB CARD \(Board\)\r?\n\/\/ =+\r?\n[ \t]*\)\}[\s\S]*?isDragging: boolean;\r?\n\}\) \{[\s\S]*?\r?\n\}\r?\n/m, () => ''));

edit('src/pages/CustomerPortalPage.tsx', 'بستن شرط history',
  (s) => !s.includes("studio.on('history') && (") || /<\/div>\r?\n[ \t]*\)\}\r?\n[ \t]*<\/div>\r?\n[ \t]*\)\}\s*\{\/\* Quotes \*\/\}/.test(s),
  once(/^([ \t]*<\/div>\r?\n)([ \t]*<\/div>\r?\n[ \t]*\)\}\r?\n\s*\{\/\* Quotes \*\/\})/m, (m, eol) => `${m[1]}                  )}${eol}${m[2]}`));

const addImport = (file, base) =>
  edit(file, 'import فونت', (s) => s.includes('sample-type-roles.css'),
    once(new RegExp(`^(import '${base}styles/sample-type)(\\.css';)`, 'm'), (m, eol) => `${m[0]}${eol}${m[1]}-roles${m[2]}`));
addImport('src/main.tsx', '\\./');
addImport('src/one/main.tsx', '@/');

edit('src/App.tsx', 'تگ TrustHostGate', (s) => s.includes('</TrustHostGate>'),
  once(/^([ \t]*)<UpdatePrompt \/>/m, (m, eol) => `${m[1]}</TrustHostGate>${eol}${m[0]}`));

edit('src/lib/hosts.ts', 'خط اضافه', (s) => !/^src\/lib\/hosts\.ts\r?\n/.test(s),
  (s) => s.replace(/^src\/lib\/hosts\.ts\r?\n/, ''));

edit('src/components/header/SiteHeader.tsx', 'TabletCta',
  (s) => !s.includes('<TabletCta') || /(function|const) TabletCta\b|import[^;]*\bTabletCta\b/.test(s),
  once(/^[ \t]*<TabletCta \/>\r?\n/m, () => ''));

/** Adds a name to the single-line-or-multiline named import from a module. */
const needName = (file, module, name) =>
  edit(file, `import ${name}`,
    (s) => [...s.matchAll(/import\s*\{([^}]*)\}\s*from/g)].some((m) => new RegExp(`(^|[\\s,])${name}([\\s,]|$)`).test(m[1])),
    once(new RegExp(`import\\s*\\{([^}]*?)(,?)(\\s*)\\}\\s*from '${module}';`), (m) => `import {${m[1]}, ${name}${m[2]}${m[3]}} from '${module}';`));
needName('src/pages/CancelSubscriptionPage.tsx', 'react-router-dom', 'Link');
needName('src/pages/WorkforceEquilibriumPage.tsx', 'lucide-react', 'Route');
needName('src/pages/HomeLifetimeGraphPage.tsx', 'lucide-react', 'Fingerprint');

console.log('\n--- فهرست بالای مقاله‌ها ---');
const center = spawnSync(process.execPath, ['scripts/design/center-articles.mjs', ...(write ? ['--write'] : [])], { stdio: 'inherit' });

if (problems.length) console.error(`\nنیاز به بررسی:\n- ${problems.join('\n- ')}`);
process.exitCode = problems.length || center.status !== 0 ? 1 : 0;
