-- DSAR access (export) + correct (field-level, audited). Run with:  supabase test db
-- Covers migration 20290312000100_dsar_access_correct.sql.
--   * release of data / corrections is impossible without the identity gate
--   * export reads only the matched owner's rows, strips secret columns and secret JSON keys
--   * atomic claim with lease, bounded attempts
--   * corrections: allow-list, ownership, validation, idempotency, audit without values
--   * status tracking (timeline) and 30-day SLA states
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- ---------------------------------------------------------------- fixtures --
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'other@rival.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'staff@vireek.test');
insert into public.profiles (id, email, full_name, phone, inbound_email_token, is_staff) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.test', 'Jane Doe', '+1 555 0100', 'tok-secret', false),
  ('00000000-0000-0000-0000-0000000000a2', 'other@rival.test', 'Rival Owner', '+1 555 0199', 'tok-other', false),
  ('00000000-0000-0000-0000-0000000000b1', 'staff@vireek.test', 'Staff', null, null, true)
  on conflict (id) do update set full_name = excluded.full_name, is_staff = excluded.is_staff,
    inbound_email_token = excluded.inbound_email_token, phone = excluded.phone;

insert into public.customers (id, user_id, name, email, phone, address) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000a1', 'Acme Customer', 'cust@acme.test', '+1 555 0111', '1 Main St'),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-0000000000a2', 'Rival Customer', 'cust@rival.test', '+1 555 0222', '2 Side St');
insert into public.integrations (user_id, integration_type, status, config) values
  ('00000000-0000-0000-0000-0000000000a1', 'crm', 'active', '{"api_key":"sk-live-1","label":"main","nested":{"access_token":"t1","region":"us"},"list":[{"password":"p","ok":1}]}');
insert into public.team_members (account_owner_id, member_email) values ('00000000-0000-0000-0000-0000000000a1', 'tech@acme.test');
insert into public.kv_no_id (user_id, k, v) values ('00000000-0000-0000-0000-0000000000a1', 'a', '1'), ('00000000-0000-0000-0000-0000000000a1', 'b', '2');

-- DSARs. A = eligible access, B = eligible correction, C = verified but only email_code (no account match), D = access, no assurance column set.
insert into public.data_subject_requests (id, reference, request_kind, requester_email, requester_name, relationship, details, status, verified_at, due_at, matched_user_id, identity_assurance) values
  ('00000000-0000-0000-0000-00000000d00a', 'DSR-TESTACCESS', 'access',  'owner@acme.test', 'Jane Doe', 'account_holder', 'Please correct the records listed.', 'in_progress', now(), now() + interval '30 days', '00000000-0000-0000-0000-0000000000a1', 'email_code+account_email_match'),
  ('00000000-0000-0000-0000-00000000d00b', 'DSR-TESTCORRECT', 'correct', 'owner@acme.test', 'Jane Doe', 'account_holder', 'Please correct the records listed.', 'in_progress', now(), now() + interval '30 days', '00000000-0000-0000-0000-0000000000a1', 'email_code+account_email_match'),
  ('00000000-0000-0000-0000-00000000d00c', 'DSR-TESTWEAK',   'access',  'weak@acme.test',  'Weak',     'account_holder', 'Please correct the records listed.', 'in_progress', now(), now() + interval '30 days', '00000000-0000-0000-0000-0000000000a1', 'email_code'),
  ('00000000-0000-0000-0000-00000000d00d', 'DSR-TESTNONE',   'correct', 'none@acme.test',  'None',     'account_holder', 'Please correct the records listed.', 'in_progress', now(), now() + interval '30 days', '00000000-0000-0000-0000-0000000000a1', null);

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

-- ---------------------------------------------------------------- timeline --
select ok(exists (select 1 from public.dsar_events where dsar_id = '00000000-0000-0000-0000-00000000d00a' and event = 'request_created'), 'timeline: creation is recorded');

-- --------------------------------------------------------------------- SLA --
select is(public.dsar_sla_state('in_progress', now() + interval '20 days', now()), 'on_track', 'sla: 20 days left = on_track');
select is(public.dsar_sla_state('in_progress', now() + interval '3 days', now()), 'due_soon', 'sla: 3 days left = due_soon');
select is(public.dsar_sla_state('in_progress', now() - interval '1 hour', now()), 'overdue', 'sla: past due = overdue');
select is(public.dsar_sla_state('completed', now() - interval '9 days', now()), 'closed', 'sla: closed requests are never overdue');
select is(public.dsar_sla_state('in_progress', null, now()), 'unknown', 'sla: missing due date is flagged, not hidden');
select is((select sla_state from public.dsar_sla_overview where reference = 'DSR-TESTACCESS'), 'on_track', 'sla view reports the state');
select is((select days_remaining from public.dsar_sla_overview where reference = 'DSR-TESTACCESS'), 30, 'sla view: 30 days remaining right after verification');
select ok(not exists (select 1 from information_schema.columns where table_name = 'dsar_sla_overview' and column_name in ('requester_email', 'requester_name')), 'sla view carries no requester identity');

-- ---------------------------------------------------- permissions (non-service) --
select is(pg_temp.as_role($$ select * from public.dsar_claim_access_export('00000000-0000-0000-0000-00000000d00a') $$, 'authenticated', '00000000-0000-0000-0000-0000000000a1'), 'err:42501', 'owners cannot call the export claim');
select is(pg_temp.as_role($$ select * from public.dsar_claim_access_export('00000000-0000-0000-0000-00000000d00a') $$, 'authenticated', '00000000-0000-0000-0000-0000000000b1'), 'err:42501', 'even staff must go through the edge function');
select is(pg_temp.as_role($$ select public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'customers', '00000000-0000-0000-0000-00000000c001', 'name', 'X', null, gen_random_uuid()) $$, 'anon'), 'err:42501', 'anon cannot correct');
select is(pg_temp.as_role($$ select count(*) from public.dsar_events $$, 'authenticated', '00000000-0000-0000-0000-0000000000a1'), 'ok', 'owner query runs (RLS filters it)');
select is((select count(*)::int from (select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true)) s), 1, 'helper');

set local request.jwt.claim.role = 'service_role';

-- ------------------------------------------------------------------- claim --
select is((select o_outcome from public.dsar_claim_access_export('00000000-0000-0000-0000-00000000d00c')), 'not_eligible', 'claim: email-code-only identity is not enough to release data');
select is((select o_outcome from public.dsar_claim_access_export('00000000-0000-0000-0000-00000000d00b')), 'not_eligible', 'claim: a correction request is not an access request');
select is((select o_outcome from public.dsar_claim_access_export(gen_random_uuid())), 'not_found', 'claim: unknown id');
select is((select o_outcome from public.dsar_claim_access_export('00000000-0000-0000-0000-00000000d00a')), 'claimed', 'claim: eligible request is claimed');
select is((select fulfilment_attempts from public.data_subject_requests where reference = 'DSR-TESTACCESS'), 1, 'claim: attempt counted');
select is((select o_outcome from public.dsar_claim_access_export('00000000-0000-0000-0000-00000000d00a')), 'busy', 'claim: a second worker is turned away while the lease is valid');
update public.data_subject_requests set fulfilment_lease_until = now() - interval '1 minute' where reference = 'DSR-TESTACCESS';
select is((select o_outcome from public.dsar_claim_access_export('00000000-0000-0000-0000-00000000d00a')), 'claimed', 'claim: an expired lease can be taken over');
select is((select fulfilment_attempts from public.data_subject_requests where reference = 'DSR-TESTACCESS'), 2, 'claim: takeover counts as a new attempt');
select ok(exists (select 1 from public.dsar_events where dsar_id = '00000000-0000-0000-0000-00000000d00a' and event = 'fulfilment_processing'), 'timeline: processing recorded');

-- --------------------------------------------------------------- inventory ---
select is((select o_rows from public.dsar_export_inventory('00000000-0000-0000-0000-0000000000a1') where o_table = 'customers'), 1::bigint, 'inventory: counts only the owner''s customers');
select is((select o_rows from public.dsar_export_inventory('00000000-0000-0000-0000-0000000000a1') where o_table = 'profiles'), 1::bigint, 'inventory: profile is included (keyed by id)');
select is((select o_rows from public.dsar_export_inventory('00000000-0000-0000-0000-0000000000a1') where o_table = 'team_members'), 1::bigint, 'inventory: team_members included (keyed by account_owner_id)');
select is((select o_rows from public.dsar_export_inventory('00000000-0000-0000-0000-0000000000a1') where o_table = 'kv_no_id'), 2::bigint, 'inventory: tables without an id column are covered');
select is((select o_key_column from public.dsar_export_inventory('00000000-0000-0000-0000-0000000000a1') where o_table = 'kv_no_id'), null, 'inventory: no key column reported for them');
select ok(not exists (select 1 from public.dsar_export_inventory('00000000-0000-0000-0000-0000000000a1') where o_table in ('dsar_exports', 'dsar_events', 'dsar_corrections', 'data_subject_requests')), 'inventory: DSAR bookkeeping tables are not part of the export');
select is((select o_excluded from public.dsar_export_inventory('00000000-0000-0000-0000-0000000000a1', array['^integrations$']) where o_table = 'integrations'), true, 'inventory: exclusion patterns mark a table excluded');
select is((select o_rows from public.dsar_export_inventory('00000000-0000-0000-0000-0000000000a1', array['^integrations$']) where o_table = 'integrations'), 0::bigint, 'inventory: excluded tables are not even counted');

-- -------------------------------------------------------------------- pages --
select is(jsonb_array_length(public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'customers', 0, 100, 'secret|token|password') -> 'rows'), 1, 'page: only the owner''s customer rows');
select is(public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'customers', 0, 100, 'secret|token|password') -> 'rows' -> 0 ->> 'name', 'Acme Customer', 'page: right row');
select is(public.dsar_export_page('00000000-0000-0000-0000-0000000000a2', 'customers', 0, 100, 'secret|token|password') -> 'rows' -> 0 ->> 'name', 'Rival Customer', 'page: another tenant gets only its own rows');
select ok(not (public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'profiles', 0, 10, 'secret|token|password') -> 'rows' -> 0) ? 'inbound_email_token', 'page: secret-looking column is dropped');
select ok((public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'profiles', 0, 10, 'secret|token|password') -> 'redacted_columns') ? 'inbound_email_token', 'page: the drop is reported, not silent');
select is(public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'integrations', 0, 10, 'secret|token|password|api_?key') -> 'rows' -> 0 -> 'config' ->> 'api_key', '[redacted]', 'page: secret JSON key redacted');
select is(public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'integrations', 0, 10, 'secret|token|password|api_?key') -> 'rows' -> 0 -> 'config' -> 'nested' ->> 'access_token', '[redacted]', 'page: nested secret JSON key redacted');
select is(public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'integrations', 0, 10, 'secret|token|password|api_?key') -> 'rows' -> 0 -> 'config' ->> 'label', 'main', 'page: harmless JSON keys survive');
select is(public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'integrations', 0, 10, 'secret|token|password|api_?key') -> 'rows' -> 0 -> 'config' -> 'list' -> 0 ->> 'password', '[redacted]', 'page: secrets inside arrays redacted');
select is(jsonb_array_length(public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'kv_no_id', 1, 10, 'secret') -> 'rows'), 1, 'page: offset works on tables without an id column');
select throws_ok($$ select public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'pg_class', 0, 10, 'secret') $$, 'P0001', 'DSAR_TABLE_NOT_EXPORTABLE', 'page: arbitrary tables are refused');
select throws_ok($$ select public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'customers; drop table customers', 0, 10, 'secret') $$, 'P0001', 'DSAR_TABLE_NOT_EXPORTABLE', 'page: injection attempt is just an unknown table');
select throws_ok($$ select public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'integrations', 0, 10, 'secret', array['^integrations$']) $$, 'P0001', 'DSAR_TABLE_NOT_EXPORTABLE', 'page: excluded tables are refused');
select throws_ok($$ select public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'customers', 0, 5000, 'secret') $$, '22023', null, 'page: limit is bounded');
select throws_ok($$ select public.dsar_export_page('00000000-0000-0000-0000-0000000000a1', 'customers', 0, 10, '') $$, '22023', null, 'page: a secret pattern is mandatory');

-- ------------------------------------------------------------------ finish ---
select lives_ok($$ select public.dsar_finish_access_export('00000000-0000-0000-0000-00000000d00a', 'us', 'dsar-exports-us', '00000000-0000-0000-0000-0000000000a1/x.zip', repeat('a', 64), 1234, 7, 42, now() + interval '7 days') $$, 'finish: records the export');
select is((select status from public.data_subject_requests where reference = 'DSR-TESTACCESS'), 'completed', 'finish: request completed');
select is((select fulfilment_state from public.data_subject_requests where reference = 'DSR-TESTACCESS'), 'delivered', 'finish: delivered');
select ok(exists (select 1 from public.dsar_events where dsar_id = '00000000-0000-0000-0000-00000000d00a' and event = 'export_delivered'), 'finish: timeline entry');
select ok(exists (select 1 from public.dsar_events where dsar_id = '00000000-0000-0000-0000-00000000d00a' and event = 'status_completed'), 'finish: status transition tracked by trigger');
select throws_ok($$ select public.dsar_finish_access_export('00000000-0000-0000-0000-00000000d00a', 'us', 'dsar-exports-us', 'p/x.zip', repeat('a', 64), 1, 1, 1, now()) $$, 'P0001', 'DSAR_NOT_ELIGIBLE', 'finish: cannot be replayed on a closed request');
select is((select o_outcome from public.dsar_claim_access_export('00000000-0000-0000-0000-00000000d00a')), 'not_eligible', 'claim: a completed request is no longer claimable');
select throws_ok($$ insert into public.dsar_exports (dsar_id, region, bucket, object_path, sha256, bytes, table_count, row_count, expires_at)
                    values ('00000000-0000-0000-0000-00000000d00b', 'us', 'recordings-us', 'p/x.zip', repeat('a', 64), 1, 1, 1, now()) $$, '23514', null, 'exports may only point into dsar-exports-* buckets');

-- failure + bounded attempts
update public.data_subject_requests set status = 'in_progress', fulfilment_state = 'none', fulfilment_attempts = 0, completed_at = null where reference = 'DSR-TESTACCESS';
select is((select o_outcome from public.dsar_claim_access_export('00000000-0000-0000-0000-00000000d00a')), 'claimed', 'retry: claim again');
select lives_ok($$ select public.dsar_fail_access_export('00000000-0000-0000-0000-00000000d00a', 'failed', 'upload_failed') $$, 'fail: recorded');
select is((select fulfilment_error from public.data_subject_requests where reference = 'DSR-TESTACCESS'), 'upload_failed', 'fail: coarse error code stored');
select throws_ok($$ select public.dsar_fail_access_export('00000000-0000-0000-0000-00000000d00a', 'delivered', 'x') $$, '22023', null, 'fail: cannot fake a delivery');
update public.data_subject_requests set fulfilment_attempts = 5 where reference = 'DSR-TESTACCESS';
select is((select o_outcome from public.dsar_claim_access_export('00000000-0000-0000-0000-00000000d00a')), 'manual', 'claim: attempts are bounded, then a human takes over');
select is((select fulfilment_state from public.data_subject_requests where reference = 'DSR-TESTACCESS'), 'manual_required', 'claim: state is manual_required');
select is(public.dsar_requeue_access_export('00000000-0000-0000-0000-00000000d00a', '00000000-0000-0000-0000-0000000000b1'), true, 'requeue: staff can put it back');
select is((select fulfilment_state from public.data_subject_requests where reference = 'DSR-TESTACCESS'), 'queued', 'requeue: queued');
select is(public.dsar_requeue_access_export('00000000-0000-0000-0000-00000000d00b', '00000000-0000-0000-0000-0000000000b1'), false, 'requeue: only access requests');

-- ------------------------------------------------------------- corrections ---
select throws_ok($$ select * from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00c', 'customers', '00000000-0000-0000-0000-00000000c001', 'name', 'New', null, gen_random_uuid()) $$, 'P0001', 'DSAR_NOT_ELIGIBLE', 'correct: access-kind request cannot correct');
select throws_ok($$ select * from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00d', 'customers', '00000000-0000-0000-0000-00000000c001', 'name', 'New', null, gen_random_uuid()) $$, 'P0001', 'DSAR_NOT_ELIGIBLE', 'correct: no identity assurance, no correction');
select throws_ok($$ select * from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'profiles', '00000000-0000-0000-0000-0000000000a1', 'email', 'x@y.zz', null, gen_random_uuid()) $$, 'P0001', 'DSAR_FIELD_NOT_CORRECTABLE', 'correct: login email is not correctable here');
select throws_ok($$ select * from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'profiles', '00000000-0000-0000-0000-0000000000a1', 'plan', 'enterprise', null, gen_random_uuid()) $$, 'P0001', 'DSAR_FIELD_NOT_CORRECTABLE', 'correct: billing fields are not correctable');
select throws_ok($$ select * from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'customers', '00000000-0000-0000-0000-00000000c002', 'name', 'Hijack', null, gen_random_uuid()) $$, 'P0001', 'DSAR_ROW_NOT_FOUND', 'correct: another tenant''s row is invisible');
select is((select name from public.customers where id = '00000000-0000-0000-0000-00000000c002'), 'Rival Customer', 'correct: other tenant untouched');
select throws_ok($$ select * from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'customers', '00000000-0000-0000-0000-00000000c001', 'email', 'not-an-email', null, gen_random_uuid()) $$, 'P0001', 'DSAR_VALUE_INVALID', 'correct: bad email');
select throws_ok($$ select * from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'customers', '00000000-0000-0000-0000-00000000c001', 'phone', 'call me maybe', null, gen_random_uuid()) $$, 'P0001', 'DSAR_VALUE_INVALID', 'correct: bad phone');
select throws_ok($$ select * from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'customers', '00000000-0000-0000-0000-00000000c001', 'name', E'Line\nBreak', null, gen_random_uuid()) $$, 'P0001', 'DSAR_VALUE_INVALID', 'correct: control characters refused');
select throws_ok($$ select * from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'customers', '00000000-0000-0000-0000-00000000c001', 'name', repeat('x', 201), null, gen_random_uuid()) $$, 'P0001', 'DSAR_VALUE_INVALID', 'correct: too long');
select throws_ok($$ select * from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'customers', '00000000-0000-0000-0000-00000000c001', 'name', '   ', null, gen_random_uuid()) $$, 'P0001', 'DSAR_VALUE_INVALID', 'correct: blank is a deletion, not a correction');

select is((select o_outcome from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'customers', '00000000-0000-0000-0000-00000000c001', 'email', '  New.Mail@Acme.TEST ', '00000000-0000-0000-0000-0000000000b1', '11111111-1111-4111-8111-111111111111')), 'applied', 'correct: applied');
select is((select email from public.customers where id = '00000000-0000-0000-0000-00000000c001'), 'new.mail@acme.test', 'correct: value normalised and stored');
select is((select old_value from public.dsar_corrections where idempotency_key = '11111111-1111-4111-8111-111111111111'), 'cust@acme.test', 'correct: old value kept as evidence');
select is((select o_outcome from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'customers', '00000000-0000-0000-0000-00000000c001', 'email', 'new.mail@acme.test', '00000000-0000-0000-0000-0000000000b1', '11111111-1111-4111-8111-111111111111')), 'duplicate', 'correct: retry with the same key is a no-op');
select is((select count(*)::int from public.dsar_corrections where dsar_id = '00000000-0000-0000-0000-00000000d00b'), 1, 'correct: exactly one log row');
select is((select o_outcome from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'customers', '00000000-0000-0000-0000-00000000c001', 'email', 'new.mail@acme.test', null, gen_random_uuid())), 'unchanged', 'correct: same value is reported unchanged, not logged');
select is((select count(*)::int from public.dsar_corrections where dsar_id = '00000000-0000-0000-0000-00000000d00b'), 1, 'correct: unchanged adds no log row');
select is((select o_outcome from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'profiles', '00000000-0000-0000-0000-0000000000a1', 'full_name', 'Jane Q. Doe', null, gen_random_uuid())), 'applied', 'correct: profile field (owner column = id)');
select is((select full_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 'Jane Q. Doe', 'correct: profile updated');
select throws_ok($$ select * from public.dsar_apply_correction('00000000-0000-0000-0000-00000000d00b', 'profiles', '00000000-0000-0000-0000-0000000000a2', 'full_name', 'Hijack', null, gen_random_uuid()) $$, 'P0001', 'DSAR_ROW_NOT_FOUND', 'correct: cannot edit another account''s profile');
select ok(not exists (select 1 from public.dsar_events where dsar_id = '00000000-0000-0000-0000-00000000d00b' and detail::text ilike '%new.mail%'), 'timeline never contains the new value');
select ok(exists (select 1 from public.dsar_events where dsar_id = '00000000-0000-0000-0000-00000000d00b' and event = 'correction_applied' and actor like 'staff:%'), 'timeline names the staff actor');
select throws_ok($$ update public.dsar_events set event = 'tampered' where dsar_id = '00000000-0000-0000-0000-00000000d00b' $$, '42501', null, 'timeline is append-only');

-- ------------------------------------------------------------------- close ---
select throws_ok($$ select public.dsar_close_request('00000000-0000-0000-0000-00000000d00d', 'rejected', 'short', '00000000-0000-0000-0000-0000000000b1') $$, 'P0001', 'DSAR_NOTE_REQUIRED', 'close: a refusal needs a written reason');
select lives_ok($$ select public.dsar_close_request('00000000-0000-0000-0000-00000000d00d', 'rejected', 'Identity could not be matched to an account owner.', '00000000-0000-0000-0000-0000000000b1') $$, 'close: refusal with reason');
select is((select status from public.data_subject_requests where reference = 'DSR-TESTNONE'), 'rejected', 'close: rejected');
select lives_ok($$ select public.dsar_close_request('00000000-0000-0000-0000-00000000d00b', 'completed', null, '00000000-0000-0000-0000-0000000000b1') $$, 'close: correction request completes after corrections exist');
select throws_ok($$ select public.dsar_close_request('00000000-0000-0000-0000-00000000d00b', 'completed', null, '00000000-0000-0000-0000-0000000000b1') $$, 'P0001', 'DSAR_NOT_ELIGIBLE', 'close: cannot close twice');
update public.data_subject_requests set status = 'in_progress' where reference = 'DSR-TESTWEAK';
select throws_ok($$ select public.dsar_close_request('00000000-0000-0000-0000-00000000d00c', 'completed', 'Sent manually by email.', '00000000-0000-0000-0000-0000000000b1') $$, 'P0001', 'DSAR_NOTHING_DONE', 'close: access cannot be marked done without delivery or the manual path');

-- ------------------------------------------------ RLS on the bookkeeping data --
reset request.jwt.claim.role;
select is(pg_temp.as_role($$ select 1 / (case when count(*) = 0 then 1 else 0 end) from public.dsar_corrections $$, 'authenticated', '00000000-0000-0000-0000-0000000000a1'), 'ok', 'owners cannot read the correction log');
select is(pg_temp.as_role($$ select 1 / (case when count(*) = 0 then 1 else 0 end) from public.dsar_events $$, 'authenticated', '00000000-0000-0000-0000-0000000000a1'), 'ok', 'owners cannot read the timeline');
select is(pg_temp.as_role($$ select 1 / (case when count(*) > 0 then 1 else 0 end) from public.dsar_events $$, 'authenticated', '00000000-0000-0000-0000-0000000000b1'), 'ok', 'staff can read the timeline');
select is(pg_temp.as_role($$ insert into public.dsar_events (dsar_id, event) values ('00000000-0000-0000-0000-00000000d00b', 'forged') $$, 'authenticated', '00000000-0000-0000-0000-0000000000b1'), 'err:42501', 'nobody writes the timeline directly');

select * from finish();
rollback;
