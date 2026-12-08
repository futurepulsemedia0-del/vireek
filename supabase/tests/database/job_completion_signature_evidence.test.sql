-- Job completion signature evidence: server stamps time + hashes, validates input, freezes evidence (pgTAP).
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@sig.test');
insert into public.jobs (id, user_id, customer_name, scheduled_datetime, job_status)
  values ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', 'Sig One', '2030-01-15 10:00+00', 'scheduled');

-- Minimal valid PNG (1x1), base64.
create or replace function pg_temp.png() returns text language sql as
$$ select 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==' $$;

select throws_ok(
  format($$update public.jobs set customer_signature_data_url = %L where id = '00000000-0000-0000-0000-0000000000e1'$$, pg_temp.png()),
  '22023', null, 'a signature without a signer name is rejected');

select throws_ok(
  $$update public.jobs set customer_signature_data_url = 'data:image/svg+xml;base64,PHN2Zz4=', customer_signature_name = 'Jane'
    where id = '00000000-0000-0000-0000-0000000000e1'$$,
  '22023', null, 'non-PNG data URLs are rejected');

select throws_ok(
  $$update public.jobs set customer_signature_data_url = 'data:image/png;base64,AAAA', customer_signature_name = 'Jane'
    where id = '00000000-0000-0000-0000-0000000000e1'$$,
  '22023', null, 'a payload without the PNG magic number is rejected');

select lives_ok(
  format($$update public.jobs set customer_signature_data_url = %L, customer_signature_name = '  Jane Doe ',
    customer_signature_at = '1999-01-01', customer_signature_method = 'typed',
    customer_signature_device = '{"user_agent":"UA","pointer":"touch","evil":"x","platform":null}'::jsonb,
    customer_signature_sha256 = repeat('0', 64)
    where id = '00000000-0000-0000-0000-0000000000e1'$$, pg_temp.png()),
  'a valid signature saves');

select is((select customer_signature_name from public.jobs where id = '00000000-0000-0000-0000-0000000000e1'), 'Jane Doe', 'name is trimmed');
select cmp_ok((select customer_signature_at from public.jobs where id = '00000000-0000-0000-0000-0000000000e1'), '>', now() - interval '1 minute', 'client timestamp is ignored; server time is stamped');
select isnt((select customer_signature_sha256 from public.jobs where id = '00000000-0000-0000-0000-0000000000e1'), repeat('0', 64), 'client hash is ignored');
select is((select customer_signature_device from public.jobs where id = '00000000-0000-0000-0000-0000000000e1'),
  '{"user_agent":"UA","pointer":"touch","source":"web"}'::jsonb, 'device info is whitelisted and bounded');

update public.jobs set customer_signature_at = '1999-01-01', customer_signature_sha256 = repeat('1', 64), customer_signature_name = 'Mallory'
  where id = '00000000-0000-0000-0000-0000000000e1';
select is((select customer_signature_name from public.jobs where id = '00000000-0000-0000-0000-0000000000e1'), 'Jane Doe', 'evidence cannot be edited in place');

update public.jobs set customer_signature_data_url = null where id = '00000000-0000-0000-0000-0000000000e1';
select is((select customer_signature_sha256 from public.jobs where id = '00000000-0000-0000-0000-0000000000e1'), null, 'clearing the signature clears all evidence');
select is((select customer_signature_device from public.jobs where id = '00000000-0000-0000-0000-0000000000e1'), null, 'and the device info');

select * from finish();
rollback;
