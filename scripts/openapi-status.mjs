#!/usr/bin/env node
/**
 * OpenAPI publisher + drift check for the public status API (supabase/functions/status-api).
 *
 *   node scripts/openapi-status.mjs generate   write public/openapi-status.json
 *   node scripts/openapi-status.mjs check      exit 1 when contract and published spec disagree (CI)
 *
 * Source of truth: supabase/functions/status-api/contract.ts (pure TypeScript, loaded natively on Node >= 22.18).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONTRACT = resolve(ROOT, 'supabase/functions/status-api/contract.ts');
const INDEX_SRC = resolve(ROOT, 'supabase/functions/status-api/index.ts');
const HANDLER_SRC = resolve(ROOT, 'supabase/functions/status-api/handler.ts');
const PUBLISHED = resolve(ROOT, 'public/openapi-status.json');
const rel = (p) => p.slice(ROOT.length + 1).replaceAll('\\', '/');

const fail = (file, message) => {
  if (process.env.GITHUB_ACTIONS === 'true') console.log(`::error file=${rel(file)},title=Status OpenAPI drift::${message}`);
  console.error(`✖ ${message}`);
};

const mode = process.argv[2];
if (mode !== 'generate' && mode !== 'check') {
  console.error('Usage: node scripts/openapi-status.mjs <generate|check>');
  process.exit(2);
}

const contract = await import(pathToFileURL(CONTRACT).href);
const spec = contract.buildOpenApiSpec(contract.PUBLIC_SERVER_URL);
const generated = contract.serializeSpec(spec);
const ops = Object.entries(spec.paths).flatMap(([p, m]) => Object.keys(m).map((k) => `${k.toUpperCase()} ${p}`));

const problems = contract.validateSpec(spec);
if (problems.length) {
  problems.forEach((p) => fail(CONTRACT, `Generated spec is invalid: ${p}`));
  process.exit(1);
}

if (mode === 'generate') {
  mkdirSync(dirname(PUBLISHED), { recursive: true });
  writeFileSync(PUBLISHED, generated);
  console.log(`✔ Wrote ${rel(PUBLISHED)}: OpenAPI ${spec.openapi}, ${ops.length} operations`);
  process.exit(0);
}

let failed = false;
// The function must take its routing and limits from the contract (no hidden routes).
const src = readFileSync(HANDLER_SRC, 'utf8');
if (!/from "\.\/contract\.ts"/.test(src) || !/resolveRoute\(/.test(src)) {
  fail(HANDLER_SRC, 'handler.ts must route through contract.ts (resolveRoute).');
  failed = true;
}
if (!/createStatusHandler/.test(readFileSync(INDEX_SRC, 'utf8'))) {
  fail(INDEX_SRC, 'index.ts must serve createStatusHandler().');
  failed = true;
}
if (!existsSync(PUBLISHED)) {
  fail(PUBLISHED, `${rel(PUBLISHED)} is missing. Run: npm run openapi:status:generate`);
  failed = true;
} else if (readFileSync(PUBLISHED, 'utf8') !== generated) {
  fail(PUBLISHED, `${rel(PUBLISHED)} is out of date. Run: npm run openapi:status:generate and commit the result.`);
  failed = true;
}
if (failed) process.exit(1);
console.log(`✔ Status OpenAPI in sync: ${ops.length} operations, ${rel(PUBLISHED)} up to date`);
