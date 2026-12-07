# Public voice benchmark — runbook and fill-in template

Page: `/benchmarks/voice` · Storage: `voice_benchmark_runs` · Harness: `scripts/voice-benchmark/` · Scorer: `supabase/functions/_shared/voice-benchmark/metrics.ts`
Related (item 94): the Open Voice Benchmark (`ovb-run`, `/open-voice-benchmark`). A run here can reference an OVB run via `results.meta.ovb_run_id`.

## Rule
No number is published unless it was measured by this harness on a **labeled** dataset. A metric with no cases reads "Not measured".

## Metrics (definitions are frozen into each run; see `METHOD` in metrics.ts)
| Metric | Unit of measure | Interval |
|---|---|---|
| Answer accuracy | labeled questions | 95% Wilson |
| Booking success | labeled booking cases | 95% Wilson |
| Price accuracy | labeled pricing cases | 95% Wilson |
| Latency p50 / p95 | agent turns, nearest-rank | none |
| WER | reference words, corpus level | none |

## Dataset you must supply — TODO(owner)
Schema: see `eval/voice-benchmark/dataset.smoke.json` (kind `synthetic_smoke`, CI only, never publishable).
- [ ] Labeled set, `meta.kind = "labeled"`, `meta.version` (e.g. `v1`), `meta.labeled_by` — TODO(owner): who labels, how many cases per metric (the page flags < 30 cases, < 100 latency turns; confirm thresholds in `VB_LOW_SAMPLE_N`).
- [ ] Source of utterances and consent to use them (do not use customer calls unless allow_model_improvement and recording consent allow it; see item 126) — TODO(owner)/TODO(counsel).
- [ ] Price policy per pricing case (`exact` / `range` / `no_quote`) — TODO(owner): real policy values; none are invented here.
- [ ] Decide whether the dataset and harness are published for third-party reproduction — TODO(owner). The page currently claims only that hashes and versions are recorded.
- [ ] Audio + ASR hypotheses for WER, and how latency is captured (`api_text` / `phone_e2e`) — TODO(owner).

## Run it
```
npm run voice-benchmark:run -- --dataset <dataset.json> --results <results.json> --out run.json
npm run voice-benchmark:run -- --verify run.json --dataset <dataset.json> --results <results.json>   # reproducibility check
SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/voice-benchmark/cli.mjs record --file run.json    # creates a DRAFT
… cli.mjs publish --id <uuid>      # refused for synthetic datasets / nothing measured
… cli.mjs retract --id <uuid> --reason "…"
```
`results.json` format: see `eval/voice-benchmark/results.smoke.json`.

## Before publishing the first run
- [ ] Human spot-check of 20+ scored cases against the raw outputs — TODO(owner)
- [ ] Marketing/legal review of any sentence that quotes a number (claims gate: `docs/compliance/claims-gate.md`) — TODO(counsel)
- [ ] Apply migration `20290312000000_voice_benchmark_runs.sql`, then `supabase test db`.
