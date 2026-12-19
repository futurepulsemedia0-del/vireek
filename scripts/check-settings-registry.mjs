#!/usr/bin/env node
// Fails CI when a /dashboard/settings/* route in src/App.tsx is missing from the settings registry,
// when a registry route does not exist in App.tsx, or when the registry is invalid.
// Run: npm run lint:settings  (Node >= 22.6 for --experimental-strip-types, handled below)
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const app = readFileSync(join(root, 'src/App.tsx'), 'utf8');
const { SETTINGS_REGISTRY, validateRegistry, SETTINGS_HUB_ROUTE, SETTINGS_REDIRECTS } = await import(
  pathToFileURL(join(root, 'src/lib/settings/registry.ts')).href
);

const appRoutes = new Set([...app.matchAll(/path=["'](\/dashboard\/[^"']+)["']/g)].map((m) => m[1]));
const settingsRoutes = [...appRoutes].filter((r) => r.startsWith('/dashboard/settings/') && !(r in SETTINGS_REDIRECTS));
const registered = new Set(SETTINGS_REGISTRY.map((x) => x.route));
const errors = validateRegistry();

for (const r of settingsRoutes) if (!registered.has(r)) errors.push(`route not in registry: ${r}`);
for (const r of registered) if (!appRoutes.has(r)) errors.push(`registry route missing from App.tsx: ${r}`);
if (!appRoutes.has(SETTINGS_HUB_ROUTE)) errors.push('hub route missing from App.tsx');
for (const [from, to] of Object.entries(SETTINGS_REDIRECTS)) {
  if (!appRoutes.has(from)) errors.push(`redirect source missing from App.tsx: ${from}`);
  if (registered.has(from)) errors.push(`redirect source must not be a registry route: ${from}`);
  if (!registered.has(to) && to !== SETTINGS_HUB_ROUTE) errors.push(`redirect target not in registry: ${to}`);
}
const hubBlock = app.match(/path="\/dashboard\/settings"[\s\S]{0,200}?<\/Route>|path="\/dashboard\/settings"[\s\S]{0,160}/);
if (!hubBlock || !hubBlock[0].includes('<SettingsHubPage')) errors.push('/dashboard/settings must render <SettingsHubPage />');

if (errors.length) {
  console.error(`Settings registry check failed (${errors.length}):\n - ${errors.join('\n - ')}`);
  process.exit(1);
}
console.log(`Settings registry OK: ${registered.size} entries, ${settingsRoutes.length} settings routes covered.`);
