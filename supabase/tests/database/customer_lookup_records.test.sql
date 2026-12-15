-- customer_lookup_records() (pgTAP). Run with:  supabase test db
-- Covers: normalized phone matching across stored formats, tenant isolation, soft-deleted / merged
-- customers, duplicate-phone ambiguity, identity binding (and its tenant check), plan + timezone,
-- ordering / limits, empty input, and grants.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@clr.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner@other-clr.test');
insert into public.profiles (id, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner')
on conflict (id) do update set role = excluded.role;

-- Customers (tenant A unless noted)
insert into public.customers (id, user_id, name, phone, deleted_at, merged_into_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'Alice Rivera', '+1 512-555-0101', null, null),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a1', 'Bob One',       '5125550202',      null, null),
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', 'Bob Two',       '(512) 555-0202',  null, null),
  ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000a1', 'Deleted Dan',   '5125550303',      now(), null),
  ('00000000-0000-0000-0000-0000000000c5', '00000000-0000-0000-0000-0000000000a1', 'Merged Mia',    '5125550404',      null, '00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000b1', 'Other Tenant',  '5125550101',      null, null);

-- Jobs: 3 stored formats of Alice's number, one soft-deleted, one on another number but linked to her id, one other tenant.
insert into public.jobs (id, user_id, customer_name, customer_phone, service_type, job_status, scheduled_datetime, deleted_at, customer_id) values
  ('00000000-0000-0000-0000-0000000001a1', '00000000-0000-0000-0000-0000000000a1', 'Alice', '(512) 555-0101', 'AC repair',   'completed', '2026-10-01 10:00+00', null, null),
  ('00000000-0000-0000-0000-0000000001a2', '00000000-0000-0000-0000-0000000000a1', 'Alice', '512.555.0101',   'Unscheduled', 'completed', null,                  null, null),
  ('00000000-0000-0000-0000-0000000001a3', '00000000-0000-0000-0000-0000000000a1', 'Alice', '5125550101',     'Trashed job', 'completed', '2026-11-01 10:00+00', now(), null),
  ('00000000-0000-0000-0000-0000000001a4', '00000000-0000-0000-0000-0000000000a1', 'Alice', '5125559999',     'Linked job',  'completed', '2026-09-01 10:00+00', null, '00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000001b1', '00000000-0000-0000-0000-0000000000b1', 'Other', '5125550101',     'Foreign job', 'completed', '2026-11-05 10:00+00', null, null);

-- Calls: 4 for Alice's number (limit 3), one from another number linked to her id.
insert into public.calls (id, user_id, caller_phone, caller_name, summary, call_datetime, customer_id) values
  ('00000000-0000-0000-0000-0000000002a1', '00000000-0000-0000-0000-0000000000a1', '+15125550101', 'Alice', 'call 1', '2026-12-01 10:00+00', null),
  ('00000000-0000-0000-0000-0000000002a2', '00000000-0000-0000-0000-0000000000a1', '512-555-0101',  'Alice', 'call 2', '2026-12-02 10:00+00', null),
  ('00000000-0000-0000-0000-0000000002a3', '00000000-0000-0000-0000-0000000000a1', '5125550101',    'Alice', 'call 3', '2026-12-03 10:00+00', null),
  ('00000000-0000-0000-0000-0000000002a4', '00000000-0000-0000-0000-0000000000a1', '5125550101',    'Alice', 'call 4', '2026-12-04 10:00+00', null),
  ('00000000-0000-0000-0000-0000000002a5', '00000000-0000-0000-0000-0000000000a1', '5125559999',    'Alice', 'linked call', '2026-12-05 10:00+00', '00000000-0000-0000-0000-0000000000c1');

-- Plans / memberships / equipment / timezone
insert into public.membership_plans (id, user_id, name, price_cents, active, created_at) values
  ('00000000-0000-0000-0000-0000000003a1', '00000000-0000-0000-0000-0000000000a1', 'Gold',   9900, true,  '2026-01-01'),
  ('00000000-0000-0000-0000-0000000003a2', '00000000-0000-0000-0000-0000000000a1', 'Silver', 5900, false, '2025-01-01');
insert into public.memberships (user_id, plan_id, customer_name, customer_phone, status) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000003a1', 'Alice', '512-555-0101', 'active');
insert into public.equipment (user_id, customer_id, equipment_type, make, status) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'furnace', 'Carrier', 'active'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'old unit', 'Trane',  'removed'),
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c2', 'boiler',  'Bosch',   'active');
update public.business_profile set timezone = 'America/Chicago' where user_id = '00000000-0000-0000-0000-0000000000a1';
insert into public.business_profile (user_id, timezone)
  select '00000000-0000-0000-0000-0000000000a1', 'America/Chicago'
  where not exists (select 1 from public.business_profile where user_id = '00000000-0000-0000-0000-0000000000a1');

create or replace function pg_temp.rec(p_phone text, p_ident uuid default null) returns jsonb language sql as $$
  select public.customer_lookup_records('00000000-0000-0000-0000-0000000000a1', p_phone, p_ident)
$$;

select is(jsonb_array_length(pg_temp.rec('+1 (512) 555-0101')->'jobs'), 2, 'jobs: three stored formats match; soft-deleted and other-tenant jobs excluded');
select is(pg_temp.rec('5125550101')->'jobs'->0->>'service_type', 'AC repair', 'jobs: newest scheduled first');
select is(pg_temp.rec('5125550101')->'jobs'->1->>'service_type', 'Unscheduled', 'jobs: unscheduled sorts last');
select is(jsonb_array_length(pg_temp.rec('5125550101')->'calls'), 3, 'calls: limited to 3 across formats');
select is(pg_temp.rec('5125550101')->'calls'->0->>'summary', 'call 4', 'calls: newest first');
select is(pg_temp.rec('5125550101')->'customers', '["00000000-0000-0000-0000-0000000000c1"]'::jsonb, 'customers: single live match (other tenant, merged and trashed rows excluded)');
select is(jsonb_array_length(pg_temp.rec('5125550101')->'equipment'), 1, 'equipment: only the active unit of the uniquely matched customer');
select is(pg_temp.rec('5125550101')->'equipment'->0->>'equipment_type', 'furnace', 'equipment: correct unit');
select is(jsonb_array_length(pg_temp.rec('5125550202')->'customers'), 2, 'ambiguous: two live customers share the number');
select is(pg_temp.rec('5125550202')->'equipment', '[]'::jsonb, 'ambiguous: equipment is never guessed');
select is(pg_temp.rec('5125550303')->'customers', '[]'::jsonb, 'trashed customer is not matched');
select is(pg_temp.rec('5125550404')->'customers', '[]'::jsonb, 'merged customer is not matched');
select is(jsonb_array_length(pg_temp.rec('5125550101', null)->'jobs'), 2, 'no identity: records of other phone numbers are not pulled in');
select is(jsonb_array_length(pg_temp.rec('5125550101', '00000000-0000-0000-0000-0000000000c1')->'jobs'), 3, 'identity bound: job on another number linked to the customer is included');
select is(pg_temp.rec('5125550101', '00000000-0000-0000-0000-0000000000c1')->'calls'->0->>'summary', 'linked call', 'identity bound: linked call included, newest first');
select is(jsonb_array_length(pg_temp.rec('5125550101', '00000000-0000-0000-0000-0000000000d1')->'jobs'), 2, 'identity of another tenant is ignored');
select is(pg_temp.rec('5125550101')->'memberships'->0->>'plan_name', 'Gold', 'membership: plan name joined, phone format differs from stored');
select is(pg_temp.rec('5125550101')->>'plan_name', 'Gold', 'offerable plan: active plans only');
select is(pg_temp.rec('5125550101')->>'timezone', 'America/Chicago', 'timezone comes from business_profile');
select is(public.customer_lookup_records('00000000-0000-0000-0000-0000000000b1', '5125550101', null)->'jobs'->0->>'service_type', 'Foreign job', 'tenant B sees only its own jobs');
select is(public.customer_lookup_records('00000000-0000-0000-0000-0000000000a1', '12', null)->'jobs', '[]'::jsonb, 'unusable phone and no identity: empty document');
select is(public.customer_lookup_records(null, '5125550101', null)->'calls', '[]'::jsonb, 'null owner: empty document');
select is(has_function_privilege('authenticated', 'public.customer_lookup_records(uuid, text, uuid)', 'execute'), false, 'grants: authenticated cannot execute');
select is(has_function_privilege('service_role', 'public.customer_lookup_records(uuid, text, uuid)', 'execute'), true, 'grants: service_role can execute');

select * from finish();
rollback;
