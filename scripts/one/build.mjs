// scripts/one/build.mjs
// Runs the console build only when VITE_ENABLED_HOSTS contains "one". Must run after the main `vite build`
// (which empties dist/).
import { rmSync } from 'node:fs';
import { build, loadEnv } from 'vite';

const env = loadEnv('production', process.cwd(), 'VITE_');
const ids = String(env.VITE_ENABLED_HOSTS ?? '').split(',').map((s) => s.trim().toLowerCase());

if (ids.includes('one')) {
  await build({ configFile: 'vite.one.config.ts' });
} else {
  rmSync('dist/_one', { recursive: true, force: true });
  console.log('[one] VITE_ENABLED_HOSTS has no "one": staff console not built.');
}
