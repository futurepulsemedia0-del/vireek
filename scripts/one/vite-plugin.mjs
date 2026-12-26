// scripts/one/vite-plugin.mjs
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseStaffRoutes, staffOnlyModules } from './staff-routes.mjs';

const VIRTUAL = 'virtual:staff-routes';
const RESOLVED = `\0${VIRTUAL}`;
const STUB = '\0staff-moved:';
export const PUBLIC_CONSOLE_PATHS = ['/', '/login', '/mfa', '/enroll', '/dashboard/settings/security'];

/** Vite applies resolve.alias before plugins, so "@/x" arrives as "/src/x" (or an absolute file path). */
export function toSpecifier(id, root) {
  const clean = id.replace(/\\/g, '/');
  const base = `${root.replace(/\\/g, '/')}/src/`;
  if (clean.startsWith(base)) return `@/${clean.slice(base.length)}`;
  return clean.startsWith('/src/') ? `@/${clean.slice('/src/'.length)}` : clean;
}

/** Marketing / customer chrome that staff pages render; the console shell replaces it. */
const CHROME = new Map([
  ['@/components/Header', 'export const Header = () => null;\n'],
  ['@/components/Footer', 'export const Footer = () => null;\n'],
  // Some staff pages wrap their content in the customer layout: keep the children, drop the navigation.
  ['@/components/DashboardNav', "import { createElement } from 'react';\nexport const DashboardNav = () => null;\nexport const DashboardLayout = ({ children }) => createElement('main', { className: 'px-4 py-8 sm:px-8' }, children);\n"],
]);
const EMPTY = '\0one-chrome:';

const appSource = (root) => readFileSync(resolve(root, 'src/App.tsx'), 'utf8');

/** Console build: exposes the staff route table and writes routes.json (used by the Worker for real 404s). */
export function staffRoutesPlugin() {
  let root = process.cwd();
  return {
    name: 'vireek-staff-routes',
    configResolved(config) {
      root = config.root;
    },
    enforce: 'pre',
    resolveId(id) {
      if (id === VIRTUAL) return RESOLVED;
      const specifier = toSpecifier(id, root);
      return CHROME.has(specifier) ? `${EMPTY}${specifier}` : null;
    },
    load(id) {
      if (id.startsWith(EMPTY)) return CHROME.get(id.slice(EMPTY.length));
      if (id !== RESOLVED) return null;
      this.addWatchFile(resolve(root, 'src/App.tsx'));
      const rows = parseStaffRoutes(appSource(root)).map((r) => {
        const pick = r.exportName === 'default' ? 'm' : `({ default: m.${r.exportName} })`;
        return `{ path: ${JSON.stringify(r.path)}, unavailable: ${r.unavailable}, load: () => import(${JSON.stringify(r.module)}).then((m) => ${pick}) }`;
      });
      return `export const STAFF_ROUTES = [\n${rows.join(',\n')}\n];\n`;
    },
    generateBundle() {
      const paths = [...PUBLIC_CONSOLE_PATHS, ...parseStaffRoutes(appSource(root)).map((r) => r.path)];
      this.emitFile({ type: 'asset', fileName: 'routes.json', source: JSON.stringify({ paths }) });
    },
  };
}

/** Customer build: when "one" is enabled, staff page modules are replaced so their code never ships. */
export function staffStubPlugin({ force = false } = {}) {
  let modules = new Map();
  let active = force;
  let root = process.cwd();
  return {
    name: 'vireek-staff-stub',
    apply: 'build',
    enforce: 'pre',
    configResolved(config) {
      const ids = String(config.env.VITE_ENABLED_HOSTS ?? '').split(',').map((s) => s.trim().toLowerCase());
      active = force || ids.includes('one');
      root = config.root;
      if (active) modules = staffOnlyModules(appSource(config.root));
    },
    resolveId(id) {
      if (!active) return null;
      const specifier = toSpecifier(id, root);
      return modules.has(specifier) ? `${STUB}${specifier}` : null;
    },
    load(id) {
      if (!id.startsWith(STUB)) return null;
      const name = modules.get(id.slice(STUB.length));
      const head = "import { StaffMovedNotice } from '@/components/StaffConsoleHandoff';\n";
      return name === 'default'
        ? `${head}export default StaffMovedNotice;\n`
        : `${head}export const ${name} = StaffMovedNotice;\nexport default StaffMovedNotice;\n`;
    },
  };
}
