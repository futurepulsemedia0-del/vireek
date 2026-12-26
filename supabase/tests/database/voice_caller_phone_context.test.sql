-- voice_caller_phone_context (pgTAP). Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, instance_id, aud, role, email) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'vcpc-a@test.local'),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'vcpc-b@test.local');

insert into public.jobs (user_id, customer_name, customer_phone, scheduled_datetime, customer_type, sla_response_hours) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'T', '(555) 010-2030',  '2026-01-01', 'residential', null),
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'T', '555.010.2030',    '2026-06-01', 'commercial', 4),
  ('aaaaaaaa-0000-0000-0000-0000000000a1', 'T', '+1 555 010 2030', null,         'residential', null),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', 'T', '5550102030',      '2026-09-01', 'commercial', 1);

insert into public.customer_memory (user_id, customer_phone, category, fact, source) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', '(555) 010-2030', 'preference',      'prefers mornings',      'manual'),
  ('aaaaaaaa-0000-0000-0000-0000000000a1', '5550102030',     'recurring_issue', 'furnace short cycles',  'manual'),
  ('aaaaaaaa-0000-0000-0000-0000000000a1', '5550102030',     'access_info',     'gate code 1234',        'manual'),
  ('aaaaaaaa-0000-0000-0000-0000000000a1', '5550102030',     'note',            'secret note',           'manual'),
  ('aaaaaaaa-0000-0000-0000-0000000000a1', '5550102030',     'property_detail', 'two dogs',              'manual'),
  ('bbbbbbbb-0000-0000-0000-0000000000b1', '5550102030',     'preference',      'OTHER TENANT FACT',     'manual');
insert into public.customer_memory (user_id, customer_phone, category, fact, source)
  select 'aaaaaaaa-0000-0000-0000-0000000000a1', '5550102030', 'preference', 'bulk ' || g, 'manual' from generate_series(1, 20) g;

select is(public.voice_caller_phone_context('aaaaaaaa-0000-0000-0000-0000000000a1', '+15550102030')->>'customer_type', 'commercial',
  'different stored formats match, newest scheduled job wins over an unscheduled one');
select is((public.voice_caller_phone_context('aaaaaaaa-0000-0000-0000-0000000000a1', '+15550102030')->>'sla_response_hours')::numeric, 4::numeric, 'sla comes from the same job');
select is(jsonb_array_length(public.voice_caller_phone_context('aaaaaaaa-0000-0000-0000-0000000000a1', '+1 (555) 010-2030')->'memories'), 12, 'memories capped at 12');
select is((select count(*)::int from jsonb_array_elements(public.voice_caller_phone_context('aaaaaaaa-0000-0000-0000-0000000000a1', '5550102030')->'memories') e
           where e->>'category' not in ('preference', 'recurring_issue')), 0, 'only preference / recurring_issue leave the database');
select is((select count(*)::int from jsonb_array_elements(public.voice_caller_phone_context('aaaaaaaa-0000-0000-0000-0000000000a1', '5550102030')->'memories') e
           where e->>'fact' ~ 'OTHER|gate code|secret|dogs'), 0, 'no other-tenant, access_info, note or property_detail text');
select is(public.voice_caller_phone_context('bbbbbbbb-0000-0000-0000-0000000000b1', '5550102030')->>'customer_type', 'commercial', 'tenant B sees its own job');
select is(jsonb_array_length(public.voice_caller_phone_context('bbbbbbbb-0000-0000-0000-0000000000b1', '5550102030')->'memories'), 1, 'tenant B sees only its own memory');
select is(public.voice_caller_phone_context('aaaaaaaa-0000-0000-0000-0000000000a1', 'anonymous'), '{"memories": [], "customer_type": null, "sla_response_hours": null}'::jsonb, 'placeholder number => empty');
select is(public.voice_caller_phone_context('aaaaaaaa-0000-0000-0000-0000000000a1', '12345'), '{"memories": [], "customer_type": null, "sla_response_hours": null}'::jsonb, 'too-short number => empty');
select is(public.voice_caller_phone_context(null, '5550102030'), '{"memories": [], "customer_type": null, "sla_response_hours": null}'::jsonb, 'null owner => empty');
select is(public.voice_caller_phone_context('aaaaaaaa-0000-0000-0000-0000000000a1', '+49 911 9999999'), '{"memories": [], "customer_type": null, "sla_response_hours": null}'::jsonb, 'unknown number => empty');
select ok(not has_function_privilege('anon', 'public.voice_caller_phone_context(uuid,text)', 'execute'), 'anon cannot execute');
select ok(not has_function_privilege('authenticated', 'public.voice_caller_phone_context(uuid,text)', 'execute'), 'authenticated cannot execute');
select ok(has_function_privilege('service_role', 'public.voice_caller_phone_context(uuid,text)', 'execute'), 'service_role can execute');

select * from finish();
rollback;
