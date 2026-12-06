-- Data residency: UK + AU, region-write guard, enforcement probe (gap E8 / T1). Run with:  supabase test db
-- Covers migration 20290312000000_data_residency_uk_au_probe.sql and docs/compliance/adr-0001-data-residency.md.
--   * uk and au exist, are NOT available and NOT enforced
--   * every region CHECK accepts uk/au and still rejects unknown codes
--   * a tenant pinned to eu cannot have regulated data written to another region (inventory, data plane)  [T1]
--   * the probe reports 'not_enforced' explicitly, names the blocking checks, detects a disabled guard
--   * enforced_at cannot be set without a fresh passing probe
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- ---------------------------------------------------------------- fixtures --
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'eu-owner@acme.test'),
  ('00000000-0000-0000-0000-0000000000e2', 'unpinned-owner@acme.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'staff@vireek.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'plain-user@vireek.test');
insert into public.profiles (id, email, is_staff) values
  ('00000000-0000-0000-0000-0000000000b1', 'staff@vireek.test', true)
  on conflict (id) do update set is_staff = excluded.is_staff;

-- Pin e1 to eu. The normal INSERT path is (correctly) blocked while eu is unenforced, so the fixture bypasses the
-- user triggers on that one table only; the guards under test stay enabled.
alter table public.tenant_residency disable trigger user;
insert into public.tenant_residency (user_id, region) values ('00000000-0000-0000-0000-0000000000e1', 'eu');
alter table public.tenant_residency enable trigger user;

-- Runs ONE statement as a role (mimicking PostgREST); returns 'ok' or 'err:<sqlstate>'. Restores the superuser role.
create or replace function pg_temp.as_role(p_sql text, p_role text, p_sub uuid default null) returns text
language plpgsql as $f$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_sub::text, ''), true);
  perform set_config('request.jwt.claim.role', p_role, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql;
    reset role;
    return 'ok';
  exception when others then
    reset role;
    return 'err:' || sqlstate;
  end;
end;
$f$;

-- ------------------------------------------------------------ 1. seed rows --
select is((select is_available from public.data_regions where code = 'uk'), false, 'uk exists and is not available');
select is((select is_available from public.data_regions where code = 'au'), false, 'au exists and is not available');
select is((select count(*)::int from public.data_regions where enforced_at is not null), 0, 'no region is enforced by the migration');

-- ------------------------------------------------------------- 2. CHECKs ----
select throws_ok($$ insert into public.data_regions (code, label) values ('xx', 'Nowhere') $$, '23514', null, 'data_regions still rejects unknown codes');
select lives_ok($$ insert into public.sealed_inventory (id, user_id, kind, source_table, source_row_id, source_column, region, key_id)
                   values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000e2', 'field', 'calls', gen_random_uuid(), 'transcript', 'au', gen_random_uuid()) $$,
                'sealed_inventory accepts au (unpinned tenant)');
select throws_ok($$ insert into public.sealed_inventory (id, user_id, kind, source_table, source_row_id, source_column, region, key_id)
                    values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000e2', 'field', 'calls', gen_random_uuid(), 'transcript', 'jp', gen_random_uuid()) $$,
                 '22023', null, 'sealed_inventory rejects unknown regions (guard fires before the CHECK)');
select lives_ok($$ insert into public.sla_incidents (title, scope, started_at) values ('UK outage', 'uk', now()) $$, 'sla_incidents accepts scope uk');
select throws_ok($$ insert into public.sla_incidents (title, scope, started_at) values ('Bad scope', 'jp', now()) $$, '23514', null, 'sla_incidents rejects unknown scope');
select lives_ok($$ select public.init_data_plane('us') $$, 'init_data_plane still accepts us');
select throws_ok($$ select public.init_data_plane('jp') $$, '22023', null, 'init_data_plane rejects unknown regions');
select ok(exists (select 1 from storage.buckets where id = 'dsar-exports-us' and not public), 'private dsar-exports-us bucket exists');

-- ------------------------------------------------------- 3. write decision ---
select is(public.residency_write_decision('eu', 'us', null), false, 'eu tenant -> us: refused');
select is(public.residency_write_decision('eu', 'eu', null), true,  'eu tenant -> eu: allowed');
select is(public.residency_write_decision('eu', 'uk', null), false, 'eu tenant -> uk: refused (no implicit EU/UK equivalence)');
select is(public.residency_write_decision('eu', 'us', 'us'), true,  'approved change eu -> us: us allowed');
select is(public.residency_write_decision('eu', 'au', 'us'), false, 'approved change only unlocks its own target');
select is(public.residency_write_decision(null, 'us', null), true,  'unpinned tenant: nothing to enforce');
select is(public.residency_write_decision('eu', null, null), false, 'null target: refused');

-- ---------------------------------------------------- 4. T1: writes refused ---
select throws_ok($$ select public.assert_region_write_allowed('00000000-0000-0000-0000-0000000000e1', 'us') $$, '42501', null, 'assert: eu tenant cannot write to us');
select lives_ok($$ select public.assert_region_write_allowed('00000000-0000-0000-0000-0000000000e1', 'eu') $$, 'assert: eu tenant may write to eu');
select throws_ok($$ select public.assert_region_write_allowed('00000000-0000-0000-0000-0000000000e1', 'zz') $$, '22023', null, 'assert: unknown region is an error, not a silent pass');

select throws_ok($$ insert into public.sealed_inventory (id, user_id, kind, source_table, source_row_id, source_column, region, key_id)
                    values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000e1', 'field', 'calls', gen_random_uuid(), 'transcript', 'us', gen_random_uuid()) $$,
                 '42501', null, 'control-plane inventory refuses a us row for an eu tenant');
select lives_ok($$ insert into public.sealed_inventory (id, user_id, kind, source_table, source_row_id, source_column, region, key_id)
                   values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000e1', 'field', 'calls', gen_random_uuid(), 'transcript', 'eu', gen_random_uuid()) $$,
                'control-plane inventory accepts an eu row for an eu tenant');

-- data plane (this test database is the us plane): an eu tenant's sealed value must not land here
select throws_ok($$ insert into public.sealed_values (id, user_id, region, key_id, table_name, row_id, column_name, ciphertext, iv, wrapped_dek)
                    values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000e1', 'us', gen_random_uuid(), 'calls', gen_random_uuid(), 'transcript', 'x', 'x', 'x') $$,
                 '42501', null, 'T1: sealed value for an eu tenant cannot be written to the us plane');
select lives_ok($$ insert into public.sealed_values (id, user_id, region, key_id, table_name, row_id, column_name, ciphertext, iv, wrapped_dek)
                   values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000e2', 'us', gen_random_uuid(), 'calls', gen_random_uuid(), 'transcript', 'x', 'x', 'x') $$,
                'sealed value for an unpinned tenant is still accepted on the us plane');

-- sealed_objects: bucket must belong to this plane (also covers the sealed_plane_guard fix: both tables work)
select lives_ok($$ insert into public.sealed_objects (id, user_id, region, key_id, source_row_id, bucket, object_path, iv, wrapped_dek, size_bytes)
                   values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000e2', 'us', gen_random_uuid(), gen_random_uuid(), 'recordings-us', 'p/x.enc', 'x', 'x', 1) $$,
                'sealed object in this plane''s bucket is accepted');
select throws_ok($$ insert into public.sealed_objects (id, user_id, region, key_id, source_row_id, bucket, object_path, iv, wrapped_dek, size_bytes)
                    values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000e2', 'us', gen_random_uuid(), gen_random_uuid(), 'recordings-eu', 'p/x.enc', 'x', 'x', 1) $$,
                 '42501', null, 'sealed object pointing at another region''s bucket is refused');

-- an APPROVED change to us legitimately unlocks writes to us (data is being moved there)
-- Fixture only: the pre-existing gate trigger refuses a request to 'us' while data_regions.enforced_at is NULL for us
-- (documented as an open decision), so the approved row is inserted with user triggers off on this one table.
alter table public.residency_change_requests disable trigger user;
insert into public.residency_change_requests (user_id, from_region, to_region, reason, status)
  values ('00000000-0000-0000-0000-0000000000e1', 'eu', 'us', 'Customer asked to move to the us region', 'approved');
alter table public.residency_change_requests enable trigger user;
select lives_ok($$ select public.assert_region_write_allowed('00000000-0000-0000-0000-0000000000e1', 'us') $$, 'approved change to us unlocks us');
select throws_ok($$ select public.assert_region_write_allowed('00000000-0000-0000-0000-0000000000e1', 'au') $$, '42501', null, 'approved change does not unlock other regions');
update public.residency_change_requests set status = 'cancelled' where user_id = '00000000-0000-0000-0000-0000000000e1';
select throws_ok($$ select public.assert_region_write_allowed('00000000-0000-0000-0000-0000000000e1', 'us') $$, '42501', null, 'a cancelled change unlocks nothing');

-- ----------------------------------------------------------- 5. the probe ----
select is(pg_temp.as_role($$ select public.data_residency_probe() $$, 'authenticated', '00000000-0000-0000-0000-0000000000c1'), 'err:42501', 'probe: ordinary users are refused');
select is(pg_temp.as_role($$ select public.data_residency_probe() $$, 'authenticated', '00000000-0000-0000-0000-0000000000b1'), 'ok', 'probe: staff may read it');
select is(pg_temp.as_role($$ select public.data_residency_probe() $$, 'service_role'), 'ok', 'probe: service role may read it');
select is(pg_temp.as_role($$ select public.data_residency_probe() $$, 'anon'), 'err:42501', 'probe: anon is refused');

set local request.jwt.claim.role = 'service_role';
select is(jsonb_array_length(public.data_residency_probe() -> 'regions'), 5, 'probe covers us, eu, uk, ca, au');

select is(public.data_residency_probe('eu') -> 'regions' -> 0 ->> 'verdict', 'not_enforced', 'eu: explicitly not enforced');
select ok((public.data_residency_probe('eu') -> 'regions' -> 0 -> 'blocking') ? 'region_available', 'eu: blocked because the region is not available');
select ok((public.data_residency_probe('eu') -> 'regions' -> 0 -> 'blocking') ? 'data_plane', 'eu: blocked because no data plane was verified');
select ok(not ((public.data_residency_probe('eu') -> 'regions' -> 0 -> 'blocking') ? 'guards_installed'), 'eu: guards themselves are installed');
select is(public.data_residency_probe('uk') -> 'regions' -> 0 ->> 'verdict', 'not_enforced', 'uk: explicitly not enforced');
select is(public.data_residency_probe('au') -> 'regions' -> 0 ->> 'verdict', 'not_enforced', 'au: explicitly not enforced');
select is(public.data_residency_probe('us') -> 'regions' -> 0 ->> 'verdict', 'enforced', 'us (this plane, buckets present, guards on): enforced');
select is((select count(*)::int from public.data_region_probes), 0, 'the read-only probe never writes');

-- a disabled guard is detected
alter table public.sealed_values disable trigger trg_sealed_values_plane;
select is(public.data_residency_probe('us') -> 'regions' -> 0 ->> 'verdict', 'not_enforced', 'a disabled plane guard flips us to not_enforced');
select ok((public.data_residency_probe('us') -> 'regions' -> 0 -> 'blocking') ? 'guards_installed', 'and names guards_installed');
alter table public.sealed_values enable trigger trg_sealed_values_plane;
select is(public.data_residency_probe('us') -> 'regions' -> 0 ->> 'verdict', 'enforced', 'enabling it again restores the verdict');

-- ---------------------------------------- 6. enforced_at needs a fresh probe --
reset request.jwt.claim.role;
select throws_ok($$ update public.data_regions set enforced_at = now() where code = 'us' $$, '22023', null, 'enforced_at refused without a probe');
select is(pg_temp.as_role($$ select public.record_region_probe('us', null) $$, 'authenticated', '00000000-0000-0000-0000-0000000000b1'), 'err:42501', 'record_region_probe is service role only');

set local request.jwt.claim.role = 'service_role';
select is(public.record_region_probe('us', null) ->> 'verdict', 'enforced', 'record: us passes');
select is((select count(*)::int from public.data_region_probes where region = 'us' and verdict = 'enforced'), 1, 'record: result stored');
select lives_ok($$ update public.data_regions set enforced_at = now() where code = 'us' $$, 'enforced_at accepted right after a passing probe');
select lives_ok($$ update public.data_regions set enforced_at = null where code = 'us' $$, 'clearing enforced_at is always allowed');

-- eu with a broken remote plane stays not enforced even though staff made it available
update public.data_regions set is_available = true where code = 'eu';
select is(public.record_region_probe('eu', '{"reachable":true,"plane_region":"us","recordings_bucket":true,"exports_bucket":true}'::jsonb) ->> 'verdict',
          'not_enforced', 'eu: a plane that identifies as us does not count');
select is(public.record_region_probe('eu', '{"reachable":false}'::jsonb) ->> 'verdict', 'not_enforced', 'eu: unreachable plane does not count');
select is(public.record_region_probe('eu', '{"reachable":true,"plane_region":"eu","recordings_bucket":true,"exports_bucket":false}'::jsonb) ->> 'verdict',
          'not_enforced', 'eu: missing export bucket does not count');
select throws_ok($$ update public.data_regions set enforced_at = now() where code = 'eu' $$, '22023', null, 'eu: failing probes never unlock enforced_at');
select is(public.record_region_probe('eu', '{"reachable":true,"plane_region":"eu","recordings_bucket":true,"exports_bucket":true}'::jsonb) ->> 'verdict',
          'enforced', 'eu: a verified plane passes');
select lives_ok($$ update public.data_regions set enforced_at = now() where code = 'eu' $$, 'eu: enforced_at accepted after the passing probe');

-- a stale probe does not count
update public.data_region_probes set checked_at = now() - interval '25 hours' where region = 'eu';
update public.data_regions set enforced_at = null where code = 'eu';
select throws_ok($$ update public.data_regions set enforced_at = now() where code = 'eu' $$, '22023', null, 'a probe older than 24h does not count');

-- probe rows are staff-readable only
reset request.jwt.claim.role;
select is(pg_temp.as_role($$ select 1 / (case when count(*) = 0 then 1 else 0 end) from public.data_region_probes $$, 'authenticated', '00000000-0000-0000-0000-0000000000c1'), 'ok', 'plain users see zero probe rows');
select is(pg_temp.as_role($$ insert into public.data_region_probes (region, verdict, checks) values ('us', 'enforced', '{}') $$, 'authenticated', '00000000-0000-0000-0000-0000000000b1'), 'err:42501', 'even staff cannot insert probe rows directly');

select * from finish();
rollback;
