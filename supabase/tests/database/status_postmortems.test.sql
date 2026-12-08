-- Staff-authored post-incident summaries + public view (pgTAP). Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000bb01', 'staff-a@pm.test'),
  ('00000000-0000-0000-0000-00000000bb02', 'staff-b@pm.test'),
  ('00000000-0000-0000-0000-00000000bb03', 'cust@pm.test');
insert into public.profiles (id, role, is_staff) values
  ('00000000-0000-0000-0000-00000000bb01', 'owner', true),
  ('00000000-0000-0000-0000-00000000bb02', 'owner', true),
  ('00000000-0000-0000-0000-00000000bb03', 'owner', false)
on conflict (id) do update set is_staff = excluded.is_staff;

insert into public.status_incidents (id, title, impact, status, component_id, summary, started_at, resolved_at) values
  ('00000000-0000-0000-0000-0000000000e1', 'Call answering delayed', 'minor', 'resolved', 'voice-ai', 'Calls rang longer than usual.', now() - interval '5 days', now() - interval '5 days' + interval '40 minutes'),
  ('00000000-0000-0000-0000-0000000000e2', 'Dashboard unavailable', 'major', 'resolved', 'dashboard', 'The dashboard did not load.', now() - interval '3 days', now() - interval '3 days' + interval '2 hours'),
  ('00000000-0000-0000-0000-0000000000e3', 'Sync delayed', 'minor', 'monitoring', 'crm-sync', 'Sync is catching up.', now() - interval '1 hour', null),
  ('00000000-0000-0000-0000-0000000000e4', 'Old incident', 'minor', 'resolved', 'api', 'Old.', now() - interval '120 days', now() - interval '120 days' + interval '1 hour');

create or replace function pg_temp.claim_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

select ok((select relrowsecurity from pg_class where oid = 'public.status_incident_postmortems'::regclass), 'postmortems table has RLS');
select ok(not has_table_privilege('anon', 'public.status_incident_postmortems', 'select'), 'anon cannot read the base table');
select ok(has_table_privilege('anon', 'public.status_postmortems_public', 'select'), 'anon can read the public view');
select ok(not has_function_privilege('anon', 'public.staff_save_postmortem(uuid,text,text,text,text)', 'execute'), 'anon cannot call the staff RPCs');

-- text guard
select is(public.status_postmortem_text_ok('A config change slowed call answering for about forty minutes.'), true, 'plain prose is allowed');
select is(public.status_postmortem_text_ok('Contact jane@example.com'), false, 'emails are refused');
select is(public.status_postmortem_text_ok('Account 3f0a6a52-6c0e-4c53-9a4d-0b8f0c6c1d11 was hit'), false, 'UUIDs are refused');
select is(public.status_postmortem_text_ok('Called +1 (555) 123-4567 back'), false, 'phone numbers are refused');
select is(public.status_postmortem_text_ok('See https://example.com/x'), false, 'links are refused');
select is(public.status_postmortem_text_ok('It took 40 minutes and 3 retries'), true, 'ordinary numbers are fine');

-- customers and anon cannot author
select pg_temp.claim_as('00000000-0000-0000-0000-00000000bb03');
set local role authenticated;
select throws_ok($$ select public.staff_save_postmortem('00000000-0000-0000-0000-0000000000e1', 'x', '', '', '') $$, '42501', null, 'a customer cannot save');
select throws_ok($$ select * from public.staff_list_postmortem_candidates(10) $$, '42501', null, 'a customer cannot list candidates');
select is((select count(*)::int from public.status_incident_postmortems), 0, 'a customer sees nothing in the base table');
reset role;

-- staff A drafts
select pg_temp.claim_as('00000000-0000-0000-0000-00000000bb01');
set local role authenticated;
select is(public.staff_save_postmortem('00000000-0000-0000-0000-0000000000e1',
  'A configuration change made new calls take longer to be answered for about forty minutes.',
  'A routing setting was changed without a staged rollout, so every call used the slower path.',
  'Some callers waited longer before Sarah picked up. No calls were lost.', 'Staged rollouts for routing settings.'), 'draft', 'staff A saves a draft');
select throws_ok($$ select public.staff_save_postmortem('00000000-0000-0000-0000-0000000000ff', 'x', '', '', '') $$, 'P0002', null, 'unknown incident is refused');
select throws_ok($$ select public.staff_save_postmortem('00000000-0000-0000-0000-0000000000e1', '   ', '', '', '') $$, '22023', null, 'empty summary is refused');
select throws_ok($$ select public.staff_publish_postmortem('00000000-0000-0000-0000-0000000000e3', true) $$, 'P0002', null, 'cannot publish without a summary');
reset role;
select is((select count(*)::int from public.status_postmortems_public), 0, 'a draft is not public');

-- publish a minor incident (same person may publish)
select pg_temp.claim_as('00000000-0000-0000-0000-00000000bb01');
set local role authenticated;
select is(public.staff_publish_postmortem('00000000-0000-0000-0000-0000000000e1', true), 'published', 'minor: the editor may publish');
reset role;
set local role anon;
select is((select count(*)::int from public.status_postmortems_public), 1, 'anon sees exactly the published summary');
select throws_ok($$ select * from public.status_incident_postmortems $$, '42501', null, 'anon still cannot read the base table');
reset role;
select is((select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema = 'public' and table_name = 'status_postmortems_public'),
  'incident_id,title,component_id,impact,started_at,resolved_at,summary,root_cause,customer_impact,follow_ups,published_at', 'the public view exposes no person identifiers');

-- editing unpublishes
select pg_temp.claim_as('00000000-0000-0000-0000-00000000bb01');
set local role authenticated;
select is(public.staff_save_postmortem('00000000-0000-0000-0000-0000000000e1',
  'A configuration change made new calls take longer to be answered for about forty minutes today.',
  'A routing setting was changed without a staged rollout, so every call used the slower path.',
  'Some callers waited longer before Sarah picked up. No calls were lost.', 'Staged rollouts for routing settings.'), 'draft', 'editing returns it to draft');
reset role;
select is((select count(*)::int from public.status_postmortems_public), 0, 'an edited summary disappears from the public page until re-published');

-- not publishable text is blocked by the table itself
select pg_temp.claim_as('00000000-0000-0000-0000-00000000bb01');
set local role authenticated;
select public.staff_save_postmortem('00000000-0000-0000-0000-0000000000e1',
  'Customer jane@example.com reported that calls took longer than usual to be answered.',
  'A routing setting was changed without a staged rollout, so every call used the slower path.',
  'Some callers waited longer before Sarah picked up. No calls were lost.', '');
select throws_ok($$ select public.staff_publish_postmortem('00000000-0000-0000-0000-0000000000e1', true) $$, '23514', null, 'an email in the text blocks publishing');
select public.staff_save_postmortem('00000000-0000-0000-0000-0000000000e1', 'Too short', '', '', '');
select throws_ok($$ select public.staff_publish_postmortem('00000000-0000-0000-0000-0000000000e1', true) $$, '23514', null, 'an incomplete summary cannot be published');

-- unresolved incident
select public.staff_save_postmortem('00000000-0000-0000-0000-0000000000e3',
  'Sync from calls into the connected CRM was delayed while a backlog was processed.',
  'A burst of events exceeded the sync worker capacity and queued up for a while.',
  'New leads appeared in the CRM later than usual. Nothing was lost.', '');
select throws_ok($$ select public.staff_publish_postmortem('00000000-0000-0000-0000-0000000000e3', true) $$, 'P0001', null, 'an unresolved incident cannot be published');

-- major incident: four eyes
select public.staff_save_postmortem('00000000-0000-0000-0000-0000000000e2',
  'The dashboard did not load for about two hours because of a failed deployment.',
  'A release shipped a faulty configuration and the rollback took longer than planned.',
  'Customers could not sign in to the dashboard. Calls kept being answered.', 'Automatic rollback on failed health checks.');
select throws_ok($$ select public.staff_publish_postmortem('00000000-0000-0000-0000-0000000000e2', true) $$, '42501', null, 'MAJOR: the last editor cannot publish');
reset role;
select pg_temp.claim_as('00000000-0000-0000-0000-00000000bb02');
set local role authenticated;
select is(public.staff_publish_postmortem('00000000-0000-0000-0000-0000000000e2', true), 'published', 'MAJOR: a second staff member can publish');
select is((select count(*)::int from public.staff_list_postmortem_candidates(50)), 4, 'staff list covers incidents of the last 180 days');
select is(public.staff_publish_postmortem('00000000-0000-0000-0000-0000000000e2', false), 'draft', 'anyone on staff can unpublish');
reset role;

-- window: an old incident never shows even if published
insert into public.status_incident_postmortems (incident_id, summary, root_cause, customer_impact, status, author_id, updated_by, published_by, published_at)
values ('00000000-0000-0000-0000-0000000000e4', 'An old incident that was fully described here for the record.', 'An old root cause that is described in enough detail.', 'Small impact.', 'published',
        '00000000-0000-0000-0000-00000000bb01', '00000000-0000-0000-0000-00000000bb01', '00000000-0000-0000-0000-00000000bb02', now());
select is((select count(*)::int from public.status_postmortems_public where incident_id = '00000000-0000-0000-0000-0000000000e4'), 0, 'incidents older than 90 days are not shown');

select * from finish();
rollback;
