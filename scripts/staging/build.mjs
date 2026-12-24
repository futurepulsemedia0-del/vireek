// scripts/staging/build.mjs
// Builds the SPA into dist-staging/ with staging values only. Never reads the root .env files.
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { PRODUCTION_PROJECT_REF, anonKeyProblem, assertNone, hostnameProblem, loadStagingEnv, refProblem } from './lib.mjs';
import { stagingIco, stagingPng, stagingSvg } from './icons.mjs';

const OUT = 'dist-staging';
const env = loadStagingEnv();
const { STAGING_HOSTNAME: hostname, STAGING_PROJECT_REF: ref, STAGING_SUPABASE_ANON_KEY: anon } = env;
assertNone([hostnameProblem(hostname, env), refProblem(ref), anonKeyProblem(anon, ref)]);

// Start from a clean slate so a production VITE_ value in the shell cannot reach the bundle.
for (const name of Object.keys(process.env)) if (name.startsWith('VITE_')) delete process.env[name];
// Optional public values, passed as STAGING_VITE_<NAME> (test keys only).
for (const [name, value] of Object.entries(env)) {
  if (name.startsWith('STAGING_VITE_')) process.env[name.slice('STAGING_'.length)] = value;
}
Object.assign(process.env, {
  VITE_SUPABASE_URL: `https://${ref}.supabase.co`,
  VITE_SUPABASE_ANON_KEY: anon,
  VITE_PUBLIC_APP_ORIGIN: `https://${hostname}`,
  VITE_APP_HOSTS: hostname,
  VITE_ENABLED_HOSTS: '',
});
assertNone(
  Object.entries(process.env)
    .filter(([name]) => name.startsWith('VITE_'))
    .map(([name, value]) =>
      value.includes(PRODUCTION_PROJECT_REF) || /pk_live_/.test(value) ? `${name} holds a production value` : null,
    ),
);

const envDir = mkdtempSync(path.join(tmpdir(), 'vireek-staging-env-'));
try {
  await build({ mode: 'staging', envDir, build: { outDir: OUT, emptyOutDir: true } });
} finally {
  rmSync(envDir, { recursive: true, force: true });
}

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
  );
const textFiles = () => walk(OUT).filter((f) => /\.(js|css|html|json|webmanifest|txt|xml|map)$/.test(f) || /_headers$/.test(f));
const leaks = () => textFiles().filter((f) => readFileSync(f, 'utf8').includes(PRODUCTION_PROJECT_REF));

// A production ref inside the compiled bundle means a value leaked or is hard-coded: stop.
assertNone(leaks().filter((f) => f.startsWith(path.join(OUT, 'assets'))).map((f) => `${f} references production`));
// Static files copied from public/ (API description, embed snippet) are pointed at staging instead.
for (const file of leaks()) {
  writeFileSync(file, readFileSync(file, 'utf8').split(PRODUCTION_PROJECT_REF).join(ref));
}
assertNone(leaks().map((f) => `${f} still references production`));

copyFileSync(path.join(OUT, 'index.html'), path.join(OUT, '_spa.html'));
for (const file of [
  'robots.txt',
  'sitemap.xml',
  '.well-known/apple-app-site-association',
  '.well-known/assetlinks.json',
]) {
  rmSync(path.join(OUT, file), { force: true });
}

const put = (file, data) => {
  if (existsSync(path.join(OUT, path.dirname(file)))) writeFileSync(path.join(OUT, file), data);
};
put('favicon.svg', stagingSvg());
put('favicon.ico', stagingIco());
put('favicon-96x96.png', stagingPng(96));
put('apple-touch-icon.png', stagingPng(180, true));
put('web-app-manifest-192x192.png', stagingPng(192, true));
put('web-app-manifest-512x512.png', stagingPng(512, true));

console.log(`[staging] ${OUT}/ ready for https://${hostname} (project ${ref}).`);
