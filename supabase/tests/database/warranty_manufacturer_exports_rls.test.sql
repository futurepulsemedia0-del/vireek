-- Manufacturer warranty exports: profiles, export log, follow-ups (pgTAP). Run with: supabase test db
-- Migration under test: 20290312000100_warranty_manufacturer_exports.sql
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner@b.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'tech@a.test');
insert into public.profiles (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner@b.test') on conflict (id) do nothing;
insert into public.team_members (account_owner_id, member_email, role, invite_status, user_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'tech@a.test', 'technician', 'active', '00000000-0000-0000-0000-0000000000a3');
insert into public.warranty_claims (id, user_id, customer_name, manufacturer, claim_deadline) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'Customer of A', 'Carrier', current_date + 3),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1', 'Customer of B', 'Trane',   current_date + 3);

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

-- 1-4 column allow-list function
select ok(public.warranty_export_columns_valid('[{"header":"Serial","source":"serial_number","required":true}]'::jsonb, 'claim'), 'valid column list accepted');
select ok(not public.warranty_export_columns_valid('[{"header":"X","source":"password"}]'::jsonb, 'claim'), 'unknown source rejected');
select ok(not public.warranty_export_columns_valid('[{"header":"P","source":"part_number"}]'::jsonb, 'claim'), 'part column rejected in claim layout');
select ok(not public.warranty_export_columns_valid('[{"header":"A","source":"serial_number"},{"header":" a ","source":"model_number"}]'::jsonb, 'claim'), 'duplicate headers rejected case-insensitively');

-- 5-8 profiles: office write, spec reference required, tenant isolation
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$insert into public.warranty_export_profiles (key, label, format, layout, columns, spec_reference)
  values ('acme_csv', 'Acme CSV', 'csv', 'claim', '[{"header":"Serial","source":"serial_number"}]', 'Acme claim form rev C')$$, 'owner can add a profile');
select throws_ok($$insert into public.warranty_export_profiles (key, label, format, layout, columns, spec_reference)
  values ('no_spec', 'No spec', 'csv', 'claim', '[{"header":"Serial","source":"serial_number"}]', 'abc')$$, '23514', null, 'spec reference is mandatory');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select is((select count(*)::int from public.warranty_export_profiles), 1, 'technician can read the account''s profiles');
select throws_ok($$insert into public.warranty_export_profiles (key, label, format, layout, columns, spec_reference)
  values ('tech_try', 'Tech', 'csv', 'claim', '[{"header":"Serial","source":"serial_number"}]', 'Tech form rev A')$$, '42501', null, 'technician cannot add a profile');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.warranty_export_profiles), 0, 'other tenant sees no profiles');

-- 9-12 export log
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.warranty_claim_log_export('10000000-0000-0000-0000-00000000000a', 'generic_csv_claim', null, 'Generic CSV',
  'csv', 'claim', 'f.csv', repeat('a', 64), 1, array['serial_number'])$$, 'owner can log an export');
select throws_ok($$select public.warranty_claim_log_export('10000000-0000-0000-0000-00000000000b', 'generic_csv_claim', null, 'Generic CSV',
  'csv', 'claim', 'f.csv', repeat('a', 64), 1, '{}')$$, 'WARRANTY_CLAIM_NOT_FOUND', 'cannot log an export for another tenant''s claim');
select throws_ok($$delete from public.warranty_claim_exports$$, '42501', null, 'clients cannot delete export history');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.warranty_claim_exports), 0, 'other tenant sees no exports');

-- 13-16 follow-ups
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.warranty_claim_add_followup('10000000-0000-0000-0000-00000000000a', 'info_requested', 'Awaiting photos', 'Asked for nameplate photo', current_date, current_date + 7)$$, 'owner can add a follow-up');
select throws_ok($$select public.warranty_claim_add_followup('10000000-0000-0000-0000-00000000000a', 'note', null, null, current_date, null)$$, 'WARRANTY_FOLLOWUP_EMPTY', 'empty follow-up rejected');
select throws_ok($$select public.warranty_claim_add_followup('10000000-0000-0000-0000-00000000000a', 'note', 'x', null, current_date + 1, null)$$, 'WARRANTY_DATE_IN_FUTURE', 'future entry date rejected');
select ok((select public.warranty_claim_resolve_followup((select id from public.warranty_claim_followups limit 1))), 'resolving works once');

-- 17-18 idempotent resolve, immutable text
select ok(not (select public.warranty_claim_resolve_followup((select id from public.warranty_claim_followups limit 1))), 'second resolve is a no-op');
reset role;
select throws_ok($$update public.warranty_claim_followups set note = 'rewritten'$$, '42501', null, 'follow-up text cannot be rewritten');

select * from finish();
rollback;
