-- Dual approval for sensitive staff operations (pgTAP).
-- Run with:  supabase test db
-- The RPCs are service_role-only, so they are called here as the table owner with an explicit actor, exactly as the
-- edge functions call them. The plan-override trigger is exercised end to end through the real
-- staff_set_entitlement() RPC while acting as an `authenticated` staff user.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- ---------------------------------------------------------------- fixtures --
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000aa01', 'staff-a@ar.test'),
  ('00000000-0000-0000-0000-00000000aa02', 'staff-b@ar.test'),
  ('00000000-0000-0000-0000-00000000aa03', 'customer@ar.test'),
  ('00000000-0000-0000-0000-00000000aa04', 'tenant@ar.test');
insert into public.profiles (id, role, is_staff) values
  ('00000000-0000-0000-0000-00000000aa01', 'owner', true),
  ('00000000-0000-0000-0000-00000000aa02', 'owner', true),
  ('00000000-0000-0000-0000-00000000aa03', 'owner', false),
  ('00000000-0000-0000-0000-00000000aa04', 'owner', false)
on conflict (id) do update set is_staff = excluded.is_staff;

create or replace function pg_temp.claim_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

-- --------------------------------------------------------------- catalog ----
select ok((select relrowsecurity from pg_class where oid = 'public.approval_requests'::regclass), 'approval_requests has RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.approval_events'::regclass), 'approval_events has RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.approval_policies'::regclass), 'approval_policies has RLS');
select ok(not has_function_privilege('authenticated', 'public.approval_request_decide(uuid,uuid,boolean,text)', 'execute'),
  'clients cannot call decide directly');
select ok(not has_function_privilege('anon', 'public.approval_consume(uuid,text,text,text,jsonb)', 'execute'),
  'anon cannot call consume');
select ok(has_function_privilege('service_role', 'public.approval_consume(uuid,text,text,text,jsonb)', 'execute'),
  'service_role can call consume');
select ok(not has_table_privilege('authenticated', 'public.approval_requests', 'insert')
      and not has_table_privilege('authenticated', 'public.approval_requests', 'update'),
  'authenticated has no write privilege on approval_requests');
select is((select count(*)::int from public.approval_policies where enforced), 0, 'nothing is enforced by default');
select is((select count(*)::int from public.approval_policies), 5, 'five sensitive actions have a policy row');

-- ---------------------------------------------------------------- create ----
select throws_ok(
  $$ select public.approval_request_create('00000000-0000-0000-0000-00000000aa03', 'data_export', 'account', 'x1', '{}'::jsonb, 'long enough reason here') $$,
  '42501', null, 'a non-staff user cannot create a request');
select throws_ok(
  $$ select public.approval_request_create('00000000-0000-0000-0000-00000000aa01', 'data_export', 'account', 'x1', '{}'::jsonb, 'too short') $$,
  '22023', null, 'a reason shorter than 15 characters is refused');
select throws_ok(
  $$ select public.approval_request_create('00000000-0000-0000-0000-00000000aa01', 'not_an_action', 'account', 'x1', '{}'::jsonb, 'long enough reason here') $$,
  '22023', null, 'an unknown action is refused');

select public.approval_request_create('00000000-0000-0000-0000-00000000aa01', 'data_export', 'account',
  '00000000-0000-0000-0000-00000000aa04', '{"scope":"full"}'::jsonb, 'Customer asked for a full export, ticket ZD-1') as rid \gset
select ok(:'rid' is not null, 'staff A can create a request');
select is(public.approval_request_create('00000000-0000-0000-0000-00000000aa01', 'data_export', 'account',
  '00000000-0000-0000-0000-00000000aa04', '{"scope":"full"}'::jsonb, 'Customer asked for a full export, ticket ZD-1'),
  :'rid'::uuid, 'the same open request is returned, not duplicated');
select is((select status from public.approval_requests where id = :'rid'::uuid), 'pending', 'new request is pending');
select is((select count(*)::int from public.approval_requests where status = 'pending'), 1, 'exactly one pending request');

-- ------------------------------------------------- self approval is blocked ----
select throws_ok(
  format($$ select public.approval_request_decide('00000000-0000-0000-0000-00000000aa01', %L::uuid, true, 'approving my own') $$, :'rid'),
  '42501', 'approval: self_approval_forbidden', 'the requester cannot approve their own request (RPC)');
select throws_ok(
  format($$ select public.approval_request_decide('00000000-0000-0000-0000-00000000aa01', %L::uuid, false, 'rejecting my own') $$, :'rid'),
  '42501', 'approval: self_approval_forbidden', 'the requester cannot decide their own request in either direction');
select is((select status from public.approval_requests where id = :'rid'::uuid), 'pending', 'still pending after the blocked attempts');
select throws_ok(
  format($$ update public.approval_requests set status = 'approved', decided_by = requested_by, decided_at = now() where id = %L::uuid $$, :'rid'),
  null, null, 'a direct UPDATE cannot make the requester the approver (CHECK / trigger)');
select throws_ok(
  format($$ update public.approval_requests set status = 'approved', decided_by = '00000000-0000-0000-0000-00000000aa03', decided_at = now() where id = %L::uuid $$, :'rid'),
  '42501', 'approval: approver must be staff', 'a direct UPDATE cannot use a non-staff approver');
select throws_ok(
  format($$ select public.approval_request_decide('00000000-0000-0000-0000-00000000aa03', %L::uuid, true, null) $$, :'rid'),
  '42501', 'approval: staff_only', 'a non-staff user cannot decide');

-- ------------------------------------------------------------- consume gate ----
select is((public.approval_consume('00000000-0000-0000-0000-00000000aa01', 'data_export', 'account',
  '00000000-0000-0000-0000-00000000aa04', '{"scope":"full"}'::jsonb)) ->> 'code', 'approval_pending',
  'consume before approval says pending');

select is(public.approval_request_decide('00000000-0000-0000-0000-00000000aa02', :'rid'::uuid, true, 'looks right'), 'approved',
  'staff B approves');
select is((select decided_by from public.approval_requests where id = :'rid'::uuid), '00000000-0000-0000-0000-00000000aa02'::uuid, 'approver recorded');
select throws_ok(
  format($$ select public.approval_request_decide('00000000-0000-0000-0000-00000000aa02', %L::uuid, true, null) $$, :'rid'),
  'P0001', null, 'an already decided request cannot be decided again');

select is((public.approval_consume('00000000-0000-0000-0000-00000000aa02', 'data_export', 'account',
  '00000000-0000-0000-0000-00000000aa04', '{"scope":"full"}'::jsonb)) ->> 'ok', 'false',
  'the approver cannot consume the approval (only the requester can)');
select is((public.approval_consume('00000000-0000-0000-0000-00000000aa01', 'data_export', 'account',
  '00000000-0000-0000-0000-00000000aa04', '{"scope":"other"}'::jsonb)) ->> 'ok', 'false',
  'different params do not match the approval');
select is((public.approval_consume('00000000-0000-0000-0000-00000000aa01', 'data_export', 'account',
  '00000000-0000-0000-0000-00000000aa99', '{"scope":"full"}'::jsonb)) ->> 'ok', 'false',
  'a different target does not match the approval');
select is((public.approval_consume('00000000-0000-0000-0000-00000000aa01', 'account_erasure', 'account',
  '00000000-0000-0000-0000-00000000aa04', '{"scope":"full"}'::jsonb)) ->> 'ok', 'false',
  'a different action does not match the approval');
select is((public.approval_consume('00000000-0000-0000-0000-00000000aa01', 'data_export', 'account',
  '00000000-0000-0000-0000-00000000aa04', '{"scope":"full"}'::jsonb)) ->> 'ok', 'true',
  'the requester consumes the matching approval once');
select is((public.approval_consume('00000000-0000-0000-0000-00000000aa01', 'data_export', 'account',
  '00000000-0000-0000-0000-00000000aa04', '{"scope":"full"}'::jsonb)) ->> 'code', 'approval_used',
  'a second use is refused (single use)');
select is((select status from public.approval_requests where id = :'rid'::uuid), 'consumed', 'status is consumed');

select is((select string_agg(event, ',' order by id) from public.approval_events where request_id = :'rid'::uuid),
  'requested,approved,consumed', 'the audit trail has requested, approved, consumed in order');

-- ---------------------------------------------------- immutability / append only ----
select throws_ok(format($$ update public.approval_requests set params = '{"scope":"x"}'::jsonb where id = %L::uuid $$, :'rid'),
  '42501', 'approval: request is immutable', 'the parameters of a request cannot be edited');
select throws_ok(format($$ update public.approval_requests set status = 'pending' where id = %L::uuid $$, :'rid'),
  'P0001', null, 'a consumed request cannot be reopened');
select throws_ok(format($$ delete from public.approval_requests where id = %L::uuid $$, :'rid'),
  '42501', null, 'requests cannot be deleted');
select throws_ok($$ update public.approval_events set event = 'denied' where id = (select min(id) from public.approval_events) $$,
  '42501', 'approval_events is append-only', 'events cannot be edited');
select throws_ok($$ delete from public.approval_events $$, '42501', 'approval_events is append-only', 'events cannot be deleted');

-- ------------------------------------------------------ reject / cancel / expiry ----
select public.approval_request_create('00000000-0000-0000-0000-00000000aa01', 'account_erasure', 'account',
  '00000000-0000-0000-0000-00000000aa04', '{}'::jsonb, 'Erasure confirmed by the account owner by phone') as rid2 \gset
select is(public.approval_request_decide('00000000-0000-0000-0000-00000000aa02', :'rid2'::uuid, false, 'no ticket'), 'rejected', 'B rejects');
select is((public.approval_consume('00000000-0000-0000-0000-00000000aa01', 'account_erasure', 'account',
  '00000000-0000-0000-0000-00000000aa04', '{}'::jsonb)) ->> 'code', 'approval_rejected', 'a rejected request cannot be used');

select public.approval_request_create('00000000-0000-0000-0000-00000000aa01', 'provider_key_change', 'provider',
  'stripe', '{"fingerprint":"abcd"}'::jsonb, 'Rotating the key after the leak review') as rid3 \gset
select throws_ok(format($$ select public.approval_request_cancel('00000000-0000-0000-0000-00000000aa02', %L::uuid) $$, :'rid3'),
  '42501', null, 'only the requester can cancel');
select is(public.approval_request_cancel('00000000-0000-0000-0000-00000000aa01', :'rid3'::uuid), 'cancelled', 'the requester can cancel');
select is((public.approval_consume('00000000-0000-0000-0000-00000000aa01', 'provider_key_change', 'provider',
  'stripe', '{"fingerprint":"abcd"}'::jsonb)) ->> 'ok', 'false', 'a cancelled request cannot be used');

-- expiry (the guard trigger forbids editing expires_at, so lift it for the fixture only)
select public.approval_request_create('00000000-0000-0000-0000-00000000aa01', 'impersonation_grant', 'account',
  '00000000-0000-0000-0000-00000000aa04', '{"minutes":30}'::jsonb, 'Support session for ticket ZD-77 as agreed') as rid4 \gset
select public.approval_request_decide('00000000-0000-0000-0000-00000000aa02', :'rid4'::uuid, true, null);
alter table public.approval_requests disable trigger trg_approval_requests_guard;
update public.approval_requests set expires_at = now() - interval '1 minute', requested_at = now() - interval '2 hours' where id = :'rid4'::uuid;
alter table public.approval_requests enable trigger trg_approval_requests_guard;
select is((public.approval_consume('00000000-0000-0000-0000-00000000aa01', 'impersonation_grant', 'account',
  '00000000-0000-0000-0000-00000000aa04', '{"minutes":30}'::jsonb)) ->> 'code', 'approval_expired', 'an expired approval cannot be used');

select public.approval_request_create('00000000-0000-0000-0000-00000000aa01', 'impersonation_grant', 'account',
  '00000000-0000-0000-0000-00000000aa03', '{"minutes":30}'::jsonb, 'Support session for ticket ZD-78 as agreed') as rid5 \gset
alter table public.approval_requests disable trigger trg_approval_requests_guard;
update public.approval_requests set expires_at = now() - interval '1 minute', requested_at = now() - interval '2 hours' where id = :'rid5'::uuid;
alter table public.approval_requests enable trigger trg_approval_requests_guard;
select is(public.approval_request_decide('00000000-0000-0000-0000-00000000aa02', :'rid5'::uuid, true, null), 'expired',
  'deciding an expired request marks it expired instead of approving it');
select is((select status from public.approval_requests where id = :'rid5'::uuid), 'expired', 'status is expired');

select is(public.approval_sweep_expired(), 1, 'sweep expires the approved-but-never-used request that ran out of time');
select is(public.approval_sweep_expired(), 0, 'a second sweep finds nothing (idempotent)');

-- ------------------------------------------------------ denial + policy audit ----
select public.approval_record_denial('00000000-0000-0000-0000-00000000aa01', null, 'data_export', 'approval_required');
select is((select count(*)::int from public.approval_events where event = 'denied'), 1, 'a denial is recorded as its own event');
select public.approval_record_denial('00000000-0000-0000-0000-00000000aa01', :'rid'::uuid, null, 'self_approval_forbidden');
select is((select action from public.approval_events where event = 'denied' and detail ->> 'code' = 'self_approval_forbidden'),
  'data_export', 'a denial tied to a request takes the action from the request');
update public.approval_policies set enforced = true where action = 'data_export';
select is((select count(*)::int from public.approval_events where event = 'policy_changed' and action = 'data_export'), 1,
  'switching enforcement is audited');
select is(public.approval_enforced('data_export'), true, 'approval_enforced reads the switch');
select is(public.approval_enforced('something_new'), true, 'an action without a policy row fails closed');
update public.approval_policies set enforced = false where action = 'data_export';

-- ------------------------------------------- plan override trigger (end to end) ----
update public.approval_policies set enforced = true where action = 'plan_override';

select pg_temp.claim_as('00000000-0000-0000-0000-00000000aa01');
set local role authenticated;
select throws_ok(
  $$ select public.staff_set_entitlement('00000000-0000-0000-0000-00000000aa04', 'ai', 'on', 'override', null, 'Goodwill gesture for the customer') $$,
  '42501', null, 'enforced: a staff override GRANT without approval is refused');
select lives_ok(
  $$ select public.staff_set_entitlement('00000000-0000-0000-0000-00000000aa04', 'ai', 'on', 'manual', null, 'Regular manual change, not an override') $$,
  'enforced: a non-override source is not gated');
select lives_ok(
  $$ select public.staff_set_entitlement('00000000-0000-0000-0000-00000000aa04', 'ai', 'off', 'override', null, 'Revoking access never needs a second person') $$,
  'enforced: turning a module OFF is not gated');
reset role;

select public.approval_request_create('00000000-0000-0000-0000-00000000aa01', 'plan_override', 'account',
  '00000000-0000-0000-0000-00000000aa04',
  '{"module":"ai","state":"on","source":"override","expires_on":null}'::jsonb, 'Goodwill gesture approved by the account manager') as rid6 \gset
select pg_temp.claim_as('00000000-0000-0000-0000-00000000aa01');
set local role authenticated;
select throws_ok(
  $$ select public.staff_set_entitlement('00000000-0000-0000-0000-00000000aa04', 'ai', 'on', 'override', null, 'Goodwill gesture for the customer') $$,
  '42501', null, 'a request that is still pending does not unlock the override');
reset role;
select public.approval_request_decide('00000000-0000-0000-0000-00000000aa02', :'rid6'::uuid, true, 'ok');

select pg_temp.claim_as('00000000-0000-0000-0000-00000000aa01');
set local role authenticated;
select lives_ok(
  $$ select public.staff_set_entitlement('00000000-0000-0000-0000-00000000aa04', 'ai', 'on', 'override', null, 'Goodwill gesture for the customer') $$,
  'with an approved matching request the override goes through');
reset role;
select is((select state from public.account_module_entitlements where tenant_id = '00000000-0000-0000-0000-00000000aa04' and module_id = 'ai'),
  'on', 'the override was applied');
select pg_temp.claim_as('00000000-0000-0000-0000-00000000aa01');
set local role authenticated;
select throws_ok(
  $$ select public.staff_set_entitlement('00000000-0000-0000-0000-00000000aa04', 'ai', 'trial', 'override', now() + interval '10 days', 'A different grant needs its own approval') $$,
  '42501', null, 'the approval was single use / a different grant is a different operation');
select throws_ok(
  $$ select public.staff_set_entitlement('00000000-0000-0000-0000-00000000aa04', 'pay', 'on', 'override', null, 'Another module needs its own approval') $$,
  '42501', null, 'approval for one module does not cover another');
reset role;

-- The approver cannot ride on the approval he gave: it belongs to the requester only.
select public.approval_request_create('00000000-0000-0000-0000-00000000aa01', 'plan_override', 'account',
  '00000000-0000-0000-0000-00000000aa04',
  '{"module":"supply","state":"on","source":"override","expires_on":null}'::jsonb, 'Supply module goodwill grant for this account') as rid7 \gset
select public.approval_request_decide('00000000-0000-0000-0000-00000000aa02', :'rid7'::uuid, true, null);
select pg_temp.claim_as('00000000-0000-0000-0000-00000000aa02');
set local role authenticated;
select throws_ok(
  $$ select public.staff_set_entitlement('00000000-0000-0000-0000-00000000aa04', 'supply', 'on', 'override', null, 'Approver trying to use his own approval') $$,
  '42501', null, 'the approver cannot use the approval for himself (only the requester can)');
reset role;

-- No signed-in staff (service role / system paths) is not gated, and neither is enforcement off.
select pg_temp.claim_as(null);
select lives_ok(
  $$ insert into public.account_module_entitlements (tenant_id, module_id, state, source, reason)
     values ('00000000-0000-0000-0000-00000000aa03', 'pay', 'on', 'override', 'system path') $$,
  'a write without a staff JWT is outside this gate');
update public.approval_policies set enforced = false where action = 'plan_override';
select pg_temp.claim_as('00000000-0000-0000-0000-00000000aa01');
set local role authenticated;
select lives_ok(
  $$ select public.staff_set_entitlement('00000000-0000-0000-0000-00000000aa04', 'connect', 'on', 'override', null, 'Enforcement is off so this passes') $$,
  'with enforcement off the override is not gated (default behaviour is unchanged)');
reset role;

-- ----------------------------------------------------------------- RLS read ----
select pg_temp.claim_as('00000000-0000-0000-0000-00000000aa03');
set local role authenticated;
select is((select count(*)::int from public.approval_requests), 0, 'a customer sees no approval requests');
reset role;
select pg_temp.claim_as('00000000-0000-0000-0000-00000000aa02');
set local role authenticated;
select ok((select count(*)::int from public.approval_requests) >= 1, 'staff can read approval requests');
select throws_ok($$ insert into public.approval_requests (action, target_type, target_id, params_hash, reason, requested_by, expires_at)
  values ('data_export', 'account', 'z', repeat('a', 64), 'direct insert attempt by staff', '00000000-0000-0000-0000-00000000aa02', now() + interval '1 hour') $$,
  '42501', null, 'staff cannot insert requests directly (only the RPC path can)');
reset role;

select * from finish();
rollback;
