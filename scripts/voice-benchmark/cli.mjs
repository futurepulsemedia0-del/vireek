#!/usr/bin/env node
// Admin CLI for stored voice-benchmark runs (service-role only; never shipped to the browser).
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/voice-benchmark/cli.mjs record  --file run.json
//   ...                                                                                 publish --id <uuid>
//   ...                                                                                 retract --id <uuid> --reason "text"
// A new run is always created as a DRAFT. Publishing is a separate, explicit step and is refused by the
// database for synthetic datasets and for runs where nothing was measured.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { positionals, values: a } = parseArgs({ allowPositionals: true, options: { file: { type: 'string' }, id: { type: 'string' }, reason: { type: 'string' } } });
const [cmd] = positionals;
const url = process.env.SUPABASE_URL?.replace(/\/+$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const fail = (m) => { console.error(`voice-benchmark cli: ${m}`); process.exit(1); };
if (!url || !key) fail('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set');

async function rpc(fn, body) {
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` }, body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) fail(`${fn} failed (${res.status}): ${text}`);
  return text ? JSON.parse(text) : null;
}

if (cmd === 'record') {
  if (!a.file) fail('--file <run.json> required');
  const record = JSON.parse(readFileSync(a.file, 'utf8'));
  console.log(`draft run id: ${await rpc('voice_benchmark_record_run', { p: record })}`);
} else if (cmd === 'publish') {
  if (!a.id) fail('--id required');
  await rpc('voice_benchmark_publish_run', { p_id: a.id });
  console.log('published.');
} else if (cmd === 'retract') {
  if (!a.id || !a.reason) fail('--id and --reason required');
  await rpc('voice_benchmark_retract_run', { p_id: a.id, p_reason: a.reason });
  console.log('retracted.');
} else fail('usage: record --file <run.json> | publish --id <uuid> | retract --id <uuid> --reason <text>');
