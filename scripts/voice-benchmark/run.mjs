#!/usr/bin/env node
// Voice benchmark harness — scores a results file against a labeled dataset and emits a run record.
//
//   node --experimental-strip-types --no-warnings scripts/voice-benchmark/run.mjs \
//        --dataset eval/voice-benchmark/dataset.smoke.json --results eval/voice-benchmark/results.smoke.json \
//        [--out run.json] [--git-commit <sha>] [--measured-at <ISO>] [--agent-slug vireek]
//
//   Reproducibility check (exit 1 when the stored metrics cannot be re-derived from the same inputs):
//        ... run.mjs --verify run.json --dataset <path> --results <path>
//
// Nothing here talks to the network or the database. Recording / publishing is scripts/voice-benchmark/cli.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import {
  buildRunRecord, canonicalJson, validateDataset, validateResults, computeMetrics,
} from '../../supabase/functions/_shared/voice-benchmark/metrics.ts';

const { values: a } = parseArgs({
  options: {
    dataset: { type: 'string' }, results: { type: 'string' }, out: { type: 'string' }, verify: { type: 'string' },
    'git-commit': { type: 'string' }, 'measured-at': { type: 'string' }, 'agent-slug': { type: 'string' },
  },
});

const fail = (m) => { console.error(`voice-benchmark: ${m}`); process.exit(1); };
const readJson = (p, what) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { return fail(`cannot read ${what} (${p}): ${e.message}`); } };
const sha = (v) => createHash('sha256').update(canonicalJson(v)).digest('hex');

if (!a.dataset || !a.results) fail('usage: --dataset <path> --results <path> [--out <path>] [--verify <record.json>]');
const dataset = readJson(a.dataset, 'dataset');
const dErr = validateDataset(dataset);
if (dErr.length) fail(`dataset invalid:\n  - ${dErr.join('\n  - ')}`);
const results = readJson(a.results, 'results');
const rErr = validateResults(results, dataset);
if (rErr.length) fail(`results invalid:\n  - ${rErr.join('\n  - ')}`);

if (a.verify) {
  const stored = readJson(a.verify, 'record');
  const again = computeMetrics(dataset, results);
  const problems = [];
  if (stored.dataset_sha256 !== sha(dataset)) problems.push('dataset hash differs');
  if (stored.results_sha256 !== sha(results)) problems.push('results hash differs');
  if (canonicalJson(stored.metrics) !== canonicalJson(again)) problems.push('metrics are not reproducible from these inputs');
  if (problems.length) fail(`verification FAILED: ${problems.join('; ')}`);
  console.log('voice-benchmark: verification OK (hashes and metrics match).');
  process.exit(0);
}

let commit = a['git-commit'] ?? null;
if (!commit) { try { commit = execFileSync('git', ['rev-parse', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || null; } catch { commit = null; } }

const record = buildRunRecord({
  dataset, results, datasetSha256: sha(dataset), resultsSha256: sha(results),
  measuredAt: a['measured-at'] ?? new Date().toISOString(), agentSlug: a['agent-slug'], gitCommit: commit,
});

const m = record.metrics;
const pct = (r) => (r.value === null ? 'not measured' : `${(r.value * 100).toFixed(1)}% (n=${r.n}, 95% CI ${(r.ci_low * 100).toFixed(1)}–${(r.ci_high * 100).toFixed(1)}%${r.missing ? `, ${r.missing} missing` : ''})`);
console.log(`dataset ${record.dataset_version} [${record.dataset_kind}] sha256 ${record.dataset_sha256.slice(0, 12)}…  agent ${record.agent_version}`);
console.log(`  answer accuracy : ${pct(m.answer_accuracy)}`);
console.log(`  booking success : ${pct(m.booking_success)}`);
console.log(`  price accuracy  : ${pct(m.price_accuracy)}`);
console.log(`  WER             : ${m.wer.value === null ? 'not measured' : `${(m.wer.value * 100).toFixed(1)}% (${m.wer.errors} errors / ${m.wer.words} words)`}`);
console.log(`  latency         : ${m.latency_ms.p50_ms === null ? 'not measured' : `p50 ${m.latency_ms.p50_ms} ms, p95 ${m.latency_ms.p95_ms} ms (n=${m.latency_ms.n}, basis ${m.latency_ms.basis})`}`);
if (record.dataset_kind !== 'labeled') console.log('  NOTE: this dataset kind is NOT publishable.');
if (a.out) { writeFileSync(a.out, `${JSON.stringify(record, null, 2)}\n`); console.log(`record written to ${a.out}`); }
