-- Right to cancel: tenant isolation, role gates, lifecycle and evidence immutability (pgTAP).
-- Run with:  supabase test db
-- Migration under test: 20290312000000_right_to_cancel.sql
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- A, B = owners of two different tenants; AT = active technician of A; AM = active admin of A; R, W = compliance staff.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner@b.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'admin@a.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'tech@a.test'),
  ('00000000-0000-0000-0000-0000000000d1', 'author@vireek.test'),
  ('00000000-0000-0000-0000-0000000000d2', 'reviewer@vireek.test');
insert into public.profiles (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@a.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner@b.test') on conflict (id) do nothing;
insert into public.team_members (account_owner_id, member_email, role, invite_status, user_id) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@a.test', 'admin',      'active', '00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000a1', 'tech@a.test',  'technician', 'active', '00000000-0000-0000-0000-0000000000a3');
insert into public.compliance_staff (user_id, role) values
  ('00000000-0000-0000-0000-0000000000d1', 'author'),
  ('00000000-0000-0000-0000-0000000000d2', 'reviewer');
insert into public.customers (id, user_id, name) values
  ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'Customer of A'),
  ('00000000-0000-0000-0000-00000000c0b1', '00000000-0000-0000-0000-0000000000b1', 'Customer of B');

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.reset_role() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); perform set_config('request.jwt.claim.sub', '', true); end $$;

-- Window for A: signed long ago, closes_at far in the past would be rejected by the CHECK on deadline, so use a future deadline.
create temp table w as
select (public.rescission_open_window(
  '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c0a1', null, null,
  'US-TX', null, 'customer_home', now(), 'America/Chicago', 3, (current_date + 5), true, false, 'test:a1'
) ->> 'window_id')::uuid as id;
grant select on w to public;
select pg_temp.reset_role();

-- 1-2 idempotent open
select is((public.rescission_open_window('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c0a1', null, null,
  'US-TX', null, 'customer_home', now(), 'America/Chicago', 3, (current_date + 5), true, false, 'test:a1') ->> 'created')::boolean,
  false, 'second open with the same key creates nothing');
select throws_ok($$select public.rescission_open_window('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000c0b1', null, null,
  'US-TX', null, 'customer_home', now(), 'America/Chicago', 3, current_date + 5, true, false, 'test:x')$$,
  'RESCISSION_SUBJECT_NOT_FOUND', 'cannot open a window on another tenant''s customer');

-- 3-5 tenant isolation on SELECT
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.contract_rescission_windows), 1, 'owner A sees own window');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.contract_rescission_windows), 0, 'owner B sees none of A''s windows');
select is((select count(*)::int from public.rescission_events), 0, 'owner B sees none of A''s events');

-- 6-8 clients cannot write directly
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$update public.contract_rescission_windows set status = 'closed'$$, '42501', 'owner cannot UPDATE a window directly');
select throws_ok($$delete from public.contract_rescission_windows$$, '42501', 'owner cannot DELETE a window');
select throws_ok($$insert into public.rescission_cancel_tokens (token_hash, window_id, user_id, expires_at) values (repeat('a',64), (select id from w), '00000000-0000-0000-0000-0000000000a1', now() + interval '1 day')$$,
  '42501', 'clients cannot create tokens');

-- 9 technician is not office staff
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.rescission_record_notice((select id from w), 'in_person_paper', 1, now(), false, null, 'owner_supplied', null, null, 'Form v1', null)$$,
  'RESCISSION_FORBIDDEN', 'technician cannot record notice');

-- 10-11 B cannot touch A's window
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.rescission_record_notice((select id from w), 'in_person_paper', 1, now(), false, null, 'owner_supplied', null, null, 'Form v1', null)$$,
  'RESCISSION_WINDOW_NOT_FOUND', 'other tenant cannot record notice');
select throws_ok($$select public.rescission_record_cancellation((select id from w), now(), 'mail', null)$$,
  'RESCISSION_WINDOW_NOT_FOUND', 'other tenant cannot record cancellation');

-- 12-15 notice lifecycle (owner A)
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select status from public.contract_rescission_windows), 'pending_notice', 'starts as pending_notice');
select throws_ok($$select public.rescission_record_notice((select id from w), 'in_person_paper', 1, now(), false, null, 'owner_supplied', null, null, 'x', null)$$,
  'RESCISSION_FORM_LABEL_REQUIRED', 'owner-supplied notice needs a form label');
select is((public.rescission_record_notice((select id from w), 'in_person_paper', 1, '2020-01-01 00:00:00+00'::timestamptz, false, null, 'owner_supplied', null, null, 'Counsel form v1', null) ->> 'complete')::boolean,
  true, 'one copy completes an owner-supplied notice');
select is((select status from public.contract_rescission_windows), 'open', 'window opens after complete notice');

-- 16 duplicate record is a no-op
select is((public.rescission_record_notice((select id from w), 'in_person_paper', 1, '2020-01-01 00:00:00+00'::timestamptz, false, null, 'owner_supplied', null, null, 'Counsel form v1', null) ->> 'recorded')::boolean,
  false, 'identical delivery is recorded once');

-- 17-18 append-only evidence
select pg_temp.reset_role();
select throws_ok($$update public.rescission_notice_deliveries set copies_given = 9$$, '42501', 'deliveries cannot be updated');
select throws_ok($$delete from public.rescission_events$$, '42501', 'events cannot be deleted');

-- 19-20 cancellation: timely, then idempotent
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is(public.rescission_record_cancellation((select id from w), now(), 'mail', 'test') ->> 'result', 'cancelled', 'timely cancellation is recorded');
select is(public.rescission_record_cancellation((select id from w), now(), 'mail', 'again') ->> 'result', 'already_cancelled', 'second cancellation is a no-op');

-- 21 timeliness function matches the TypeScript contract
select pg_temp.reset_role();
select is(array[
  public.rescission_is_timely('2026-03-06 04:59:59+00', '2026-03-06 05:00:00+00', '2026-03-02 15:00:00+00'),
  public.rescission_is_timely('2026-03-06 05:00:00+00', '2026-03-06 05:00:00+00', '2026-03-02 15:00:00+00'),
  public.rescission_is_timely('2026-04-01 00:00:00+00', '2026-03-06 05:00:00+00', null),
  public.rescission_is_timely('2026-03-11 00:00:00+00', '2026-03-06 05:00:00+00', '2026-03-10 12:00:00+00')],
  array[true, false, true, true], 'rescission_is_timely mirrors isCancellationTimely()');

-- 22-24 notice text catalog: no seeded wording, approval gate, immutability
select is((select count(*)::int from public.rescission_notice_texts), 0, 'no notice wording is seeded (counsel supplies it)');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
insert into public.rescission_notice_texts (id, jurisdiction, version, title, body_template, status)
  values ('00000000-0000-0000-0000-0000000000f1', 'US', 1, 'Test text', 'Placeholder body {{deadline_date}}', 'in_review');
select throws_ok($$update public.rescission_notice_texts set status = 'approved', legal_reviewer = 'X', legal_reviewed_at = now()$$,
  'RESCISSION_NOTICE_APPROVAL_FORBIDDEN', 'an author cannot approve');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
update public.rescission_notice_texts set status = 'approved', legal_reviewer = 'Reviewer Name', legal_reviewed_at = now();
select throws_ok($$update public.rescission_notice_texts set body_template = 'changed'$$, 'RESCISSION_NOTICE_IMMUTABLE', 'approved wording is immutable');

select * from finish();
rollback;
