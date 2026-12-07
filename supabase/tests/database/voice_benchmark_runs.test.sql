-- Public voice benchmark (pgTAP): validator, draft/publish/retract lifecycle, immutability, public read path.
-- Migration under test: 20290312000000_voice_benchmark_runs.sql          Run with:  supabase test db
-- NOT EXECUTED when this file was written (no database was available); run it before release.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

create or replace function pg_temp.metrics(n int, v numeric) returns jsonb language sql as $$
  select jsonb_build_object(
    'answer_accuracy', jsonb_build_object('n', n, 'value', case when n = 0 then null else v end),
    'booking_success', jsonb_build_object('n', 0, 'value', null),
    'price_accuracy',  jsonb_build_object('n', 0, 'value', null),
    'wer',             jsonb_build_object('n', 0, 'value', null),
    'latency_ms',      jsonb_build_object('n', 0, 'p50_ms', null, 'p95_ms', null))
$$;
create or replace function pg_temp.payload(p_hash text, p_kind text, p_metrics jsonb) returns jsonb language sql as $$
  select jsonb_build_object('agent_version', 'v-test', 'dataset_version', 'd1', 'dataset_kind', p_kind,
    'dataset_sha256', repeat(p_hash, 64), 'dataset_size', '{"answer_cases":3}'::jsonb, 'results_sha256', repeat('b', 64),
    'harness_version', '1.0.0', 'latency_basis', 'api_text', 'measured_at', '2030-01-01T00:00:00Z', 'metrics', p_metrics,
    'method', '{"rules":[]}'::jsonb)
$$;

-- validator: "no numbers unless measured"
select ok(public.voice_benchmark_metrics_ok(pg_temp.metrics(3, 0.5)), 'valid metrics accepted');
select ok(not public.voice_benchmark_metrics_ok(pg_temp.metrics(0, 0.5) || jsonb_build_object('answer_accuracy', jsonb_build_object('n', 0, 'value', 0.5))), 'a value with n = 0 is rejected');
select ok(not public.voice_benchmark_metrics_ok(pg_temp.metrics(3, 1.5)), 'ratio above 1 rejected');
select ok(not public.voice_benchmark_metrics_ok('{"answer_accuracy":{"n":1,"value":1}}'::jsonb), 'missing families rejected');
select ok(not public.voice_benchmark_metrics_ok(pg_temp.metrics(3, 0.5) || '{"extra":{}}'::jsonb), 'unknown family rejected');

-- privileges
select ok(not has_table_privilege('anon', 'public.voice_benchmark_runs', 'select'), 'anon cannot read the table');
select ok(not has_table_privilege('authenticated', 'public.voice_benchmark_runs', 'insert'), 'clients cannot insert');
select ok(has_function_privilege('anon', 'public.voice_benchmark_public_runs()', 'execute'), 'anon can call the public read RPC');
select ok(not has_function_privilege('anon', 'public.voice_benchmark_record_run(jsonb)', 'execute'), 'anon cannot record');

-- lifecycle
select lives_ok($$select public.voice_benchmark_record_run(pg_temp.payload('a', 'synthetic_smoke', pg_temp.metrics(3, 0.5)))$$, 'record a smoke draft');
select throws_ok($$select public.voice_benchmark_publish_run((select id from public.voice_benchmark_runs where dataset_kind = 'synthetic_smoke'))$$, null, null, 'smoke dataset cannot be published');
select is(public.voice_benchmark_record_run(pg_temp.payload('c', 'labeled', pg_temp.metrics(3, 0.5))), public.voice_benchmark_record_run(pg_temp.payload('c', 'labeled', pg_temp.metrics(3, 0.5))), 'record is idempotent');
select lives_ok($$select public.voice_benchmark_publish_run((select id from public.voice_benchmark_runs where dataset_kind = 'labeled'))$$, 'labeled run publishes');
select is(jsonb_array_length(public.voice_benchmark_public_runs()), 1, 'only the published run is public (drafts stay hidden)');
select throws_ok($$update public.voice_benchmark_runs set metrics = pg_temp.metrics(3, 0.9) where status = 'published'$$, 'VBR_IMMUTABLE: a published run can only be retracted', 'published run is immutable');
select throws_ok($$delete from public.voice_benchmark_runs where status = 'published'$$, 'VBR_IMMUTABLE: published or retracted runs cannot be deleted', 'published run cannot be deleted');
select lives_ok($$select public.voice_benchmark_retract_run((select id from public.voice_benchmark_runs where status = 'published'), 'test retraction')$$, 'retract');
select ok(not (public.voice_benchmark_public_runs() -> 0 ? 'metrics'), 'retracted run exposes no metrics');
select ok((public.voice_benchmark_public_runs() -> 0 ->> 'retraction_reason') = 'test retraction', 'retraction reason is public');

-- staff gate
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select throws_ok($$select public.voice_benchmark_record_run('{}'::jsonb)$$, 'FORBIDDEN: Vireek staff only', 'non-staff cannot record');

select * from finish();
rollback;
