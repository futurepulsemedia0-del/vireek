// Run: node --test scripts/domains/app-url-split.test.mjs
// Guard: an Edge Function that builds a signed-in link must not read SITE_URL on its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = 'supabase/functions';
const APP_LINK = /\}\/(?:dashboard|staff|onboarding)\b/;
const BARE_SITE = /(?<!\|\| )(?:Deno\.env\.get|\benv)\(["']SITE_URL["']\)/;

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.ts') && !p.endsWith('.test.ts')) files.push(p);
  }
})(ROOT);

test('files with signed-in links read APP_URL first', () => {
  const offenders = files.filter((f) => {
    const src = readFileSync(f, 'utf8');
    // notification-router also builds the public /ack/ link, so it keeps one SITE_URL read on purpose.
    if (f.endsWith(join('notification-router', 'index.ts'))) return !src.includes('APP_URL');
    return APP_LINK.test(src) && BARE_SITE.test(src);
  });
  assert.deepEqual(offenders, []);
});
