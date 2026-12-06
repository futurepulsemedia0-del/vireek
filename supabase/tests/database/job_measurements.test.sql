-- Job measurements (IAQ + thermal): shape constraints, server-derived ΔT, image checks, provenance,
-- evidence-chain sealing, append-only, tenant isolation (pgTAP).   Run with:  supabase test db
-- NOT RUN by the author: no Postgres was available. Run on staging before release.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- ---------------------------------------------------------------- fixtures --
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@jm.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'other@jm.test');

insert into public.jobs (id, user_id, customer_name, scheduled_datetime, job_status) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000a1', 'Acme', now(), 'scheduled'),
  ('00000000-0000-0000-0000-00000000c0b1', '00000000-0000-0000-0000-0000000000b1', 'Other', now(), 'scheduled');

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.act_as_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
create or replace function pg_temp.act_as_admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- ------------------------------------------------------------- structure ----
select has_table('public', 'job_measurements');
select ok((select relrowsecurity from pg_class where oid = 'public.job_measurements'::regclass), 'RLS enabled');
select ok(not has_table_privilege('anon', 'public.job_measurements', 'select'), 'anon has no access');
select ok(not has_table_privilege('authenticated', 'public.job_measurements', 'update'), 'authenticated cannot UPDATE');
select ok(not has_table_privilege('authenticated', 'public.job_measurements', 'delete'), 'authenticated cannot DELETE');
select has_column('public', 'inspection_reports', 'measurements', 'report snapshot column exists');

-- --------------------------------------------------------------- IAQ -------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');

select lives_ok($$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, co2_ppm, rel_humidity_pct, location_label)
  values ('00000000-0000-0000-0000-00000000c001', 'iaq_reading', now() - interval '2 minutes', 'manual', 812, 45.3, 'Living room')
$$, 'owner can record an IAQ reading');

select pg_temp.act_as_admin();
select is((select user_id from public.job_measurements limit 1), '00000000-0000-0000-0000-0000000000a1'::uuid, 'tenant stamped from the job');
select is((select captured_by from public.job_measurements limit 1), '00000000-0000-0000-0000-0000000000a1'::uuid, 'captured_by comes from the session');
select ok((select recorded_at is not null from public.job_measurements limit 1), 'server stamps recorded_at');
select is((select count(*)::int from public.job_evidence_chain_entries
           where job_id = '00000000-0000-0000-0000-00000000c001' and kind = 'measurement' and source_key like 'measurement:%'),
          1, 'IAQ reading sealed into the evidence chain');
select ok((select chain_entry_id is not null from public.job_measurements limit 1), 'chain_entry_id recorded');
select is((public.job_evidence_chain_verify('00000000-0000-0000-0000-00000000c001') ->> 'valid')::boolean, true, 'chain still verifies');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source)
  values ('00000000-0000-0000-0000-00000000c001', 'iaq_reading', now(), 'manual')
$$, '23514', null, 'IAQ with no value is rejected');
select throws_ok($$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, rel_humidity_pct)
  values ('00000000-0000-0000-0000-00000000c001', 'iaq_reading', now(), 'manual', 140)
$$, '23514', null, 'impossible humidity is rejected');
select throws_ok($$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, co2_ppm, emissivity)
  values ('00000000-0000-0000-0000-00000000c001', 'iaq_reading', now(), 'manual', 600, 0.9)
$$, '23514', null, 'IAQ row cannot carry thermal fields');
select throws_ok($$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, co2_ppm)
  values ('00000000-0000-0000-0000-00000000c001', 'iaq_reading', now() + interval '1 hour', 'manual', 600)
$$, 'P0001', null, 'measurement time in the future is rejected');
select throws_ok($$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, co2_ppm)
  values ('00000000-0000-0000-0000-00000000c001', 'iaq_reading', now(), 'instrument_ble', 600)
$$, 'P0001', null, 'instrument source requires a device label');

-- --------------------------------------------------------------- thermal ----
-- no uploaded file yet
select throws_ok(format($f$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, emissivity, spot_temp_c, reference_temp_c,
                                       image_path, image_sha256, image_mime, image_bytes)
  values ('00000000-0000-0000-0000-00000000c001', 'thermal_image', now(), 'file_upload', 0.95, 30, 21.5, %L, %L, 'image/jpeg', 2048)
$f$, '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-00000000c001/thermal/' || repeat('a', 64) || '.jpg', repeat('a', 64)),
  'P0001', null, 'thermal image that was never uploaded is rejected');

select pg_temp.act_as_admin();
insert into storage.objects (bucket_id, name, metadata) values
  ('job-evidence-chain', '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-00000000c001/thermal/' || repeat('a', 64) || '.jpg', '{"size": 2048}'::jsonb);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok(format($f$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, device_label, emissivity, spot_temp_c, reference_temp_c, delta_t_c,
                                       image_path, image_sha256, image_mime, image_bytes)
  values ('00000000-0000-0000-0000-00000000c001', 'thermal_image', now() - interval '1 minute', 'file_upload', 'Camera X', 0.95, 30, 21.5, 999, %L, %L, 'image/jpeg', 2048)
$f$, '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-00000000c001/thermal/' || repeat('a', 64) || '.jpg', repeat('a', 64)),
  'thermal image with a matching uploaded file is accepted');

select pg_temp.act_as_admin();
select is((select delta_t_c from public.job_measurements where measurement_type = 'thermal_image'), 8.50::numeric, 'ΔT derived on the server; client value 999 discarded');
select is((select count(*)::int from public.job_evidence_chain_entries
           where job_id = '00000000-0000-0000-0000-00000000c001' and kind = 'measurement'), 2, 'thermal image sealed too');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok(format($f$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, emissivity, spot_temp_c,
                                       image_path, image_sha256, image_mime, image_bytes)
  values ('00000000-0000-0000-0000-00000000c001', 'thermal_image', now(), 'file_upload', 0.95, 30, %L, %L, 'image/jpeg', 2048)
$f$, 'wrong/path.jpg', repeat('a', 64)), 'P0001', null, 'path must be the content-addressed path');
select throws_ok(format($f$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, emissivity, spot_temp_c,
                                       image_path, image_sha256, image_mime, image_bytes)
  values ('00000000-0000-0000-0000-00000000c001', 'thermal_image', now(), 'file_upload', 0.95, 30, %L, %L, 'image/jpeg', 999)
$f$, '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-00000000c001/thermal/' || repeat('a', 64) || '.jpg', repeat('a', 64)),
  'P0001', null, 'declared size must match the stored object');
select throws_ok(format($f$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, spot_temp_c,
                                       image_path, image_sha256, image_mime, image_bytes)
  values ('00000000-0000-0000-0000-00000000c001', 'thermal_image', now(), 'file_upload', 30, %L, %L, 'image/jpeg', 2048)
$f$, '00000000-0000-0000-0000-0000000000a1/00000000-0000-0000-0000-00000000c001/thermal/' || repeat('a', 64) || '.jpg', repeat('a', 64)),
  '23514', null, 'emissivity is mandatory for a thermal image');

-- ------------------------------------------------------------ corrections ---
select lives_ok($$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, co2_ppm, supersedes_id)
  select job_id, 'iaq_reading', now(), 'manual', 790, id from public.job_measurements_current
  where measurement_type = 'iaq_reading' limit 1
$$, 'a reading can be corrected by a superseding row');
select is((select count(*)::int from public.job_measurements_current where measurement_type = 'iaq_reading'), 1, 'current view hides the superseded row');
select throws_ok($$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, co2_ppm, supersedes_id)
  select job_id, 'iaq_reading', now(), 'manual', 700, supersedes_id from public.job_measurements where supersedes_id is not null limit 1
$$, '23505', null, 'the same row cannot be superseded twice');

-- ------------------------------------------------------------ append-only ---
select throws_ok($$update public.job_measurements set co2_ppm = 1$$, '42501', null, 'authenticated cannot update');
select pg_temp.act_as_admin();
select throws_ok($$update public.job_measurements set co2_ppm = 1$$, 'P0001', null, 'even the service role cannot update (trigger)');
select throws_ok($$delete from public.job_measurements$$, 'P0001', null, 'even the service role cannot delete a row directly');
select throws_ok($$truncate public.job_measurements$$, 'P0001', null, 'truncate is blocked');

-- --------------------------------------------------------- tenant isolation -
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.job_measurements), 0, 'other tenant sees none of the rows');
select throws_ok($$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, co2_ppm)
  values ('00000000-0000-0000-0000-00000000c001', 'iaq_reading', now(), 'manual', 500)
$$, '42501', null, 'other tenant cannot write to this tenant''s job');
select lives_ok($$
  insert into public.job_measurements (job_id, measurement_type, measured_at, source, co2_ppm)
  values ('00000000-0000-0000-0000-00000000c0b1', 'iaq_reading', now(), 'manual', 500)
$$, 'other tenant can write to its own job');

select pg_temp.act_as_anon();
select throws_ok($$select * from public.job_measurements$$, '42501', null, 'anon cannot read');

-- ----------------------------------------------------- job deletion cascade -
select pg_temp.act_as_admin();
select lives_ok($$delete from public.jobs where id = '00000000-0000-0000-0000-00000000c0b1'$$, 'deleting a job cascades to its measurements');
select is((select count(*)::int from public.job_measurements where job_id = '00000000-0000-0000-0000-00000000c0b1'), 0, 'cascade removed them');

select * from finish();
rollback;
