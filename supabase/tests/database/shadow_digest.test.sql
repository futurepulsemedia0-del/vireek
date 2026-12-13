-- Shadow Mode digest hardening: atomic claim, back-off, grants, event kinds, tenant isolation (pgTAP).
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'owner-a@digest.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'owner-b@digest.test');
insert into public.shadow_trials (id, user_id) values
  ('20000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1'),
  ('20000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c2');

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.act_service() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
end $$;

select pg_temp.act_service();

-- claim ---------------------------------------------------------------------
select is(public.shadow_digest_claim('20000000-0000-0000-0000-0000000000a1', 3, '{1}'), true, 'first claim of day 3 wins');
select is((select digests_sent from public.shadow_trials where id = '20000000-0000-0000-0000-0000000000a1'), '{1,3}'::integer[], 'day 1 is marked superseded together with the claim');
select is(public.shadow_digest_claim('20000000-0000-0000-0000-0000000000a1', 3, '{1}'), false, 'a second (overlapping) claim of the same day loses');
select throws_ok($$select public.shadow_digest_claim('20000000-0000-0000-0000-0000000000a1', 5, '{}')$$, '22023', 'invalid digest day', 'unknown day is rejected');
select throws_ok($$select public.shadow_digest_claim('20000000-0000-0000-0000-0000000000a1', 3, '{3}')$$, '22023', 'invalid superseded digest days', 'a superseded day must be earlier than the claimed day');
select throws_ok($$select public.shadow_digest_claim('20000000-0000-0000-0000-0000000000a1', 7, '{2}')$$, '22023', 'invalid superseded digest days', 'a superseded day must be one of 1/3/7');

-- settle / back-off -------------------------------------------------------------
select public.shadow_digest_settle('20000000-0000-0000-0000-0000000000a1', 3, false);
select is((select digests_sent from public.shadow_trials where id = '20000000-0000-0000-0000-0000000000a1'), '{1}'::integer[], 'a failed send releases only the claimed day');
select is((select digest_attempts from public.shadow_trials where id = '20000000-0000-0000-0000-0000000000a1'), 1, 'failure increments the attempt counter');
select ok((select digest_retry_at between now() + interval '29 minutes' and now() + interval '31 minutes' from public.shadow_trials where id = '20000000-0000-0000-0000-0000000000a1'), 'first back-off is 30 minutes');
select public.shadow_digest_settle('20000000-0000-0000-0000-0000000000a1', 3, false);
select ok((select digest_retry_at between now() + interval '59 minutes' and now() + interval '61 minutes' from public.shadow_trials where id = '20000000-0000-0000-0000-0000000000a1'), 'second back-off doubles to 60 minutes');
select public.shadow_digest_settle('20000000-0000-0000-0000-0000000000a1', 3, true);
select is((select digest_attempts from public.shadow_trials where id = '20000000-0000-0000-0000-0000000000a1'), 0, 'success resets attempts');
select is((select digest_retry_at from public.shadow_trials where id = '20000000-0000-0000-0000-0000000000a1'), null::timestamptz, 'success clears the retry time');

update public.shadow_trials set status = 'cancelled' where id = '20000000-0000-0000-0000-0000000000b1';
select is(public.shadow_digest_claim('20000000-0000-0000-0000-0000000000b1', 1, '{}'), false, 'a cancelled trial cannot be claimed (no email after data deletion)');

-- audit kinds -----------------------------------------------------------------------
select lives_ok($$insert into public.shadow_events (user_id, trial_id, kind) values ('00000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000a1', 'digest_failed'), ('00000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000a1', 'digest_skipped')$$, 'digest_failed / digest_skipped are valid event kinds');
select throws_ok($$insert into public.shadow_events (user_id, trial_id, kind) values ('00000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000a1', 'bogus')$$, '23514', null, 'unknown event kinds are still rejected');

-- privileges + isolation --------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.shadow_digest_claim(uuid,integer,integer[])', 'execute')
      and not has_function_privilege('anon', 'public.shadow_digest_settle(uuid,integer,boolean)', 'execute')
      and has_function_privilege('service_role', 'public.shadow_digest_claim(uuid,integer,integer[])', 'execute'), 'only service_role may claim / settle');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$update public.shadow_trials set digest_attempts = 0, digests_sent = '{}'$$, '42501', null, 'tenants cannot reset digest state');
select is((select count(*)::int from public.shadow_trials), 1, 'tenant A sees only its own trial row (new columns included)');

select ok((select count(*) from pg_indexes where indexname = 'idx_shadow_trials_digest_pending') = 1, 'partial index for the digest scan exists');

select * from finish();
rollback;
