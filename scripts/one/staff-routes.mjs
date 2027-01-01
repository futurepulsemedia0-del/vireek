// scripts/one/staff-routes.mjs
// Derives the staff route table from src/App.tsx, which stays the single source of truth.
// Used by the console build and by the customer build (to leave staff pages out).

const LAZY = /const (\w+) = lazy\(\(\) =>\s*import\('([^']+)'\)(?:\.then\(\(m\) => \(\{ default: m\.(\w+) \}\)\))?\)/g;
const STAFF_ROUTE = /<Route\s+path="([^"]+)"\s+element=\{\s*<StaffRoute>\s*(?:<Suspense[^\n]*?>\s*)?<(\w+)/g;
/** Placeholder page shared with customer routes: never stubbed, never listed in the console menu. */
export const UNAVAILABLE_MODULE = '@/pages/FeatureUnavailablePage';
/** StaffRoute paths outside /staff. Mirrors LEGACY_STAFF_ALIASES in src/lib/hosts.ts (a test fails on drift). */
export const ALIASES = { '/dashboard/hiring': '/hiring', '/dashboard/sarah/studio': '/sarah/studio', '/dashboard/design-system': '/design-system' };

export function consolePathFor(legacy) {
  if (ALIASES[legacy]) return ALIASES[legacy];
  if (legacy.startsWith('/staff/')) return legacy.slice('/staff'.length);
  throw new Error(`StaffRoute outside /staff without an alias: ${legacy}. Add it to ALIASES and LEGACY_STAFF_ALIASES.`);
}

export function parseStaffRoutes(source) {
  const lazy = new Map();
  for (const m of source.matchAll(LAZY)) lazy.set(m[1], { module: m[2], exportName: m[3] ?? 'default' });
  const routes = new Map();
  let matched = 0;
  for (const m of source.matchAll(STAFF_ROUTE)) {
    matched += 1;
    const page = lazy.get(m[2]);
    if (!page) throw new Error(`No lazy() import found for staff component ${m[2]}`);
    routes.set(m[1], { legacy: m[1], path: consolePathFor(m[1]), ...page, unavailable: page.module === UNAVAILABLE_MODULE });
  }
  // A route written in an unrecognised shape must break the build, never silently disappear.
  const declared = source.split('<StaffRoute>').length - 1;
  if (matched !== declared) throw new Error(`Parsed ${matched} staff routes but App.tsx has ${declared} <StaffRoute> elements`);
  return [...routes.values()];
}

/** module specifier -> named export, for pages that exist only for staff. */
export function staffOnlyModules(source) {
  return new Map(parseStaffRoutes(source).filter((r) => !r.unavailable).map((r) => [r.module, r.exportName]));
}
