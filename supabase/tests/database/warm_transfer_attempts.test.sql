-- warm_transfer_attempts ledger (pgTAP). Run with:  supabase test db
-- Requires 20290404000000_warm_transfer_on_call.sql and 20290407000000_warm_transfer_ledger_v2.sql.
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

-- ------------------------------------------------------------------ objects --
select has_table('public', 'warm_transfer_attempts', 'ledger table exists');
select is((select relrowsecurity from pg_class where oid = 'public.warm_transfer_attempts'::regclass), true, 'RLS is enabled');
select is(has_table_privilege('anon', 'public.warm_transfer_attempts', 'SELECT'), false, 'anon cannot read');
select is(has_table_privilege('authenticated', 'public.warm_transfer_attempts', 'SELECT'), true, 'authenticated can read (RLS filters)');
select is(
  has_table_privilege('authenticated', 'public.warm_transfer_attempts', 'INSERT')
  or has_table_privilege('authenticated', 'public.warm_transfer_attempts', 'UPDATE')
  or has_table_privilege('authenticated', 'public.warm_transfer_attempts', 'DELETE'),
  false, 'authenticated cannot write');

-- ----------------------------------------------------------------- fixtures --
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000007a1', 'wt-a@test.local'),
  ('00000000-0000-0000-0000-0000000007b1', 'wt-b@test.local'),
  ('00000000-0000-0000-0000-0000000007c1', 'wt-c@test.local');
insert into public.profiles (id, email)
  select id, email from auth.users where id in (
    '00000000-0000-0000-0000-0000000007a1', '00000000-0000-0000-0000-0000000007b1', '00000000-0000-0000-0000-0000000007c1')
  on conflict (id) do nothing;

set local role service_role;
select lives_ok($$insert into public.warm_transfer_attempts (user_id, vapi_call_id, attempt_no, source, transfer_mode, destination_last4)
  values ('00000000-0000-0000-0000-0000000007a1', 'wt-call-1', 1, 'on_call_rotation', 'warm_message', '4417')$$, 'service_role can insert');
select lives_ok($$insert into public.warm_transfer_attempts (user_id, vapi_call_id, attempt_no, source, transfer_mode, initiated_by)
  values ('00000000-0000-0000-0000-0000000007a1', 'wt-call-1', 2, 'profile_escalation', 'cold', 'operator')$$, 'operator attempt 2 for the same call is allowed');
select lives_ok($$insert into public.warm_transfer_attempts (user_id, vapi_call_id, source, transfer_mode)
  values ('00000000-0000-0000-0000-0000000007b1', 'wt-call-9', 'forwarding_number', 'cold')$$, 'tenant B row');

-- --------------------------------------------------------------- constraints --
select throws_ok($$insert into public.warm_transfer_attempts (user_id, vapi_call_id, attempt_no, source, transfer_mode)
  values ('00000000-0000-0000-0000-0000000007a1', 'wt-call-1', 1, 'forwarding_number', 'cold')$$,
  '23505', null, 'same (tenant, call, attempt) is rejected: webhook retries cannot duplicate');
select throws_ok($$insert into public.warm_transfer_attempts (user_id, vapi_call_id, source, transfer_mode)
  values ('00000000-0000-0000-0000-0000000007a1', 'x1', 'bogus', 'cold')$$, '23514', null, 'unknown source is rejected');
select throws_ok($$insert into public.warm_transfer_attempts (user_id, vapi_call_id, source, transfer_mode)
  values ('00000000-0000-0000-0000-0000000007a1', 'x2', 'forwarding_number', 'warm_summary')$$, '23514', null, 'unknown mode is rejected');
select throws_ok($$insert into public.warm_transfer_attempts (user_id, vapi_call_id, source, transfer_mode, destination_last4)
  values ('00000000-0000-0000-0000-0000000007a1', 'x3', 'forwarding_number', 'cold', '+15551234567')$$, '23514', null, 'a full phone number cannot be stored');
select throws_ok($$insert into public.warm_transfer_attempts (user_id, vapi_call_id, attempt_no, source, transfer_mode)
  values ('00000000-0000-0000-0000-0000000007a1', 'x4', 11, 'forwarding_number', 'cold')$$, '23514', null, 'attempt_no above 10 is rejected');
select throws_ok($$insert into public.warm_transfer_attempts (user_id, vapi_call_id, source, transfer_mode, initiated_by)
  values ('00000000-0000-0000-0000-0000000007a1', 'x5', 'forwarding_number', 'cold', 'robot')$$, '23514', null, 'unknown initiator is rejected');

-- -------------------------------------------------------- immutability / status --
select throws_ok($$update public.warm_transfer_attempts set vapi_call_id = 'other' where vapi_call_id = 'wt-call-1' and attempt_no = 1$$,
  '23514', null, 'identity columns cannot change');
select throws_ok($$update public.warm_transfer_attempts set initiated_by = 'operator' where vapi_call_id = 'wt-call-1' and attempt_no = 1$$,
  '23514', null, 'initiated_by cannot change');
select lives_ok($$update public.warm_transfer_attempts set status = 'unconfirmed', detail = 'assistant-forwarded-call' where vapi_call_id = 'wt-call-1' and attempt_no = 1$$,
  'planned -> unconfirmed is allowed');
select lives_ok($$update public.warm_transfer_attempts set status = 'no_answer', detail = 'call.forwarding.no-answer' where vapi_call_id = 'wt-call-1' and attempt_no = 1$$,
  'unconfirmed -> no_answer is allowed');
select throws_ok($$update public.warm_transfer_attempts set status = 'failed' where vapi_call_id = 'wt-call-1' and attempt_no = 1$$,
  '23514', null, 'a terminal status is final');
select is((select updated_at >= created_at from public.warm_transfer_attempts where vapi_call_id = 'wt-call-1' and attempt_no = 1), true,
  'updated_at is maintained by the trigger (now() is frozen inside one transaction)');
reset role;

-- ------------------------------------------------------------ tenant boundary --
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000007a1', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007a1","role":"authenticated"}', true);
select is((select count(*)::int from public.warm_transfer_attempts), 2, 'tenant A sees only its own two attempts');
select is((select count(*)::int from public.warm_transfer_attempts where user_id = '00000000-0000-0000-0000-0000000007b1'), 0, 'tenant A cannot see tenant B');
select throws_ok($$update public.warm_transfer_attempts set status = 'failed'$$, '42501', null, 'authenticated cannot update');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000007b1', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007b1","role":"authenticated"}', true);
select is((select count(*)::int from public.warm_transfer_attempts), 1, 'tenant B sees only its own attempt');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000007c1', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000007c1","role":"authenticated"}', true);
select is((select count(*)::int from public.warm_transfer_attempts), 0, 'a tenant without attempts sees none');
reset role;

select * from finish();
rollback;
