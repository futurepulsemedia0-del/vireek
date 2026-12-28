#!/usr/bin/env node
// Applies every edit to existing files. Safe to run twice; writes nothing unless all edits can be applied.
// Run from the project root:  node scripts/dsdocs/apply-edits.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const files = new Map();
const problems = [];
const done = [];

const load = (path) => {
  if (!files.has(path)) {
    const raw = readFileSync(path, 'utf8');
    files.set(path, { raw, crlf: raw.includes('\r\n'), text: raw.replaceAll('\r\n', '\n') });
  }
  return files.get(path);
};

/** mode: 'after' adds below the anchor's line, 'before' above it, 'replace' swaps the anchor text. */
function edit(id, path, mode, anchor, code, applied) {
  const file = load(path);
  if (file.text.includes(applied ?? code)) return done.push(`${id} already applied`);
  const parts = file.text.split(anchor);
  if (parts.length !== 2) return problems.push(`${id} ${path}: expected 1 match, found ${parts.length - 1} for: ${anchor}`);
  const at = parts[0].length;
  if (mode === 'replace') file.text = parts[0] + code + parts[1];
  else if (mode === 'before') {
    const start = file.text.lastIndexOf('\n', at) + 1;
    file.text = `${file.text.slice(0, start)}${code}\n${file.text.slice(start)}`;
  } else {
    const end = file.text.indexOf('\n', at + anchor.length);
    file.text = `${file.text.slice(0, end)}\n${code}${file.text.slice(end)}`;
  }
  done.push(`${id} applied`);
}

const APP = 'src/App.tsx';
const NAV = 'src/components/DashboardNav.tsx';

edit('1a', APP, 'after', 'const StaffChangeCalendarPage = lazy(',
  "const DesignSystemDocsPage = lazy(() => import('@/pages/DesignSystemDocsPage').then((m) => ({ default: m.DesignSystemDocsPage })));");
edit('1b', APP, 'after', 'path="/staff/change-calendar"',
  '        <Route path="/dashboard/design-system" element={<StaffRoute><DesignSystemDocsPage /></StaffRoute>} />', 'path="/dashboard/design-system"');
if (load(APP).text.includes('<TrustHostGate')) edit('1c', APP, 'after', '</CareersHostGate>', '        </TrustHostGate>', '</TrustHostGate>');

edit('2a', NAV, 'after', 'import { ImpersonationBanner }', "import { useIsStaff } from '@/hooks/useIsStaff';");
edit('2b', NAV, 'replace', "hiddenUnless?: 'pest_ops';", "hiddenUnless?: 'pest_ops' | 'staff_docs';");
if (!/\bPaintbrush,/.test(load(NAV).text)) problems.push(`2c ${NAV}: the Paintbrush icon is not imported from lucide-react`);
edit('2c', NAV, 'after', "{ label: 'My Account',",
  "  { label: 'Design System', href: '/dashboard/design-system', icon: Paintbrush, hiddenUnless: 'staff_docs' },", "href: '/dashboard/design-system'");
edit('2d', NAV, 'replace', 'const { isOwner, permissions } = useAuth();\n  const { enabled: partsSourcingOn }',
  'const { user, isOwner, permissions } = useAuth();\n  const isStaff = useIsStaff(user?.id);\n  const { enabled: partsSourcingOn }', 'const isStaff = useIsStaff(user?.id);');
edit('2e', NAV, 'after', "...(pestOps.enabled ? ['pest_ops'] : []),", "    ...(isStaff ? ['staff_docs'] : []),");

edit('3', 'package.json', 'after', '"lint:design":',
  '    "ds:inventory": "node scripts/dsdocs/build-inventory.mjs",\n    "ds:inventory:check": "node scripts/dsdocs/build-inventory.mjs --check",', '"ds:inventory":');

const hosts = load('src/lib/hosts.ts');
if (hosts.text.startsWith('src/lib/hosts.ts\n')) {
  hosts.text = hosts.text.slice(hosts.text.indexOf('\n') + 1);
  done.push('4 applied');
} else done.push('4 not needed');

edit('5', 'src/lib/surface/navHubs.ts', 'replace', 'dashboard builder|data protection', 'dashboard builder|data protection|design system', '|design system');

// Text insertion keeps the locale files' formatting untouched.
for (const [lang, label] of [['en', 'Design System'], ['fa', 'سیستم طراحی']]) {
  const path = `src/locales/${lang}/dashboard.json`;
  const file = load(path);
  const { nav } = JSON.parse(file.text);
  if (nav.items?.design_system) done.push(`6 ${lang} already applied`);
  else if (nav.items) edit(`6 ${lang}`, path, 'replace', '"items": {', `"items": { "design_system": "${label}",`);
  else edit(`6 ${lang}`, path, 'before', '"mainNavigation":', `    "items": { "design_system": "${label}" },`);
  try {
    JSON.parse(file.text);
  } catch {
    problems.push(`6 ${lang} ${path}: the result would not be valid JSON`);
  }
}

edit('7', 'src/styles/color-law.css', 'before', '/* 3. Dashboards carry their own token copies',
  `/* Dark theme: the primary fill is near-white, so its text must be near-black. */
html:root:root.dark:not(.a11y-high-contrast, .a11y-light-contrast, .a11y-dark-contrast) {
  --on-accent: 20 20 19;
  --on-cta: 20 20 19;
}
`, '/* Dark theme: the primary fill is near-white');

if (problems.length) {
  console.error(`Nothing was written. Fix these first:\n${problems.join('\n')}`);
  process.exit(1);
}
for (const [path, f] of files) {
  const next = f.crlf ? f.text.replaceAll('\n', '\r\n') : f.text;
  if (next !== f.raw) writeFileSync(path, next);
}
console.log(done.join('\n'));
