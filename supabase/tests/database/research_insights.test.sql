-- User-research repository: staff-only RLS, constraints, PII guard, consent gate, audit (pgTAP).
-- Needs 20290312000102_research_insights.sql applied.  Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(54);

-- ---------------------------------------------------------------- fixtures --
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'staff@ri.test'),
  ('00000000-0000-0000-0000-0000000000e2', 'owner-a@ri.test'),   -- account that consents to research
  ('00000000-0000-0000-0000-0000000000e3', 'owner-b@ri.test'),   -- account that declined
  ('00000000-0000-0000-0000-0000000000e4', 'owner-c@ri.test');   -- account never asked
update public.profiles set is_staff = true where id = '00000000-0000-0000-0000-0000000000e1';

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.act_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
create or replace function pg_temp.act_admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- ------------------------------------------------------- insights (as staff) --
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');

select lives_ok($$insert into public.research_insights (id, kind, title, summary, source_type, evidence_type, tags, feature_areas)
  values ('20000000-0000-0000-0000-000000000001', 'hypothesis', 'Owners skip the setup checklist', 'Seen in the funnel, not yet asked.', 'analytics', 'instrumented', '{onboarding,activation}', '{dashboard}')$$,
  'staff can record a hypothesis with tags and a linked feature area');
select lives_ok($$insert into public.research_insights (id, kind, title, summary, source_type, source_ref, evidence_type, confidence, severity, tags, feature_areas, observed_in, of_sessions)
  values ('20000000-0000-0000-0000-000000000002', 'finding', 'Status button is missed with gloves', 'Two of five participants tapped the wrong control.', 'usability_session', 'S03,S04', 'observed', 'medium', 'S1', '{gloves,tap_target}', '{technician_app,dispatch}', 2, 5)$$,
  'staff can record a finding that names its source');

select throws_ok($$insert into public.research_insights (kind, title, summary, source_type, evidence_type) values ('finding', 'No source', 'x', 'interview', 'observed')$$, '23514', null,
  'a finding must name its source');
select throws_ok($$insert into public.research_insights (title, summary, source_type, evidence_type, confidence) values ('t', 's', 'survey', 'self_reported', 'high')$$, '23514', null,
  'self-reported evidence cannot carry high confidence');
select throws_ok($$insert into public.research_insights (title, summary, source_type, evidence_type, quote) values ('t', 's', 'interview', 'observed', 'I never read the manual')$$, '23514', null,
  'a verbatim quote needs recorded participant consent');
select lives_ok($$insert into public.research_insights (title, summary, source_type, evidence_type, quote, participant_ref, participant_consent_recorded)
  values ('t', 's', 'interview', 'observed', 'I never read the manual', 'P07', true)$$,
  'a quote with consent and a pseudonym is accepted');
select throws_ok($$insert into public.research_insights (title, summary, source_type, evidence_type, participant_ref) values ('t', 's', 'interview', 'observed', 'John Smith')$$, '23514', null,
  'participants must be pseudonyms (Pnn), not names');
select throws_ok($$insert into public.research_insights (title, summary, source_type, evidence_type, tags) values ('t', 's', 'interview', 'observed', '{"Bad Tag"}')$$, '23514', null,
  'tags must be lower-case slugs');
select throws_ok($$insert into public.research_insights (title, summary, source_type, evidence_type, feature_areas) values ('t', 's', 'interview', 'observed', '{aa,bb,cc,dd,ee,ff,gg,hh,ii,jj,kk}')$$, '23514', null,
  'at most 10 feature areas');
select throws_ok($$insert into public.research_insights (title, summary, source_type, evidence_type, observed_in, of_sessions) values ('t', 's', 'interview', 'observed', 6, 5)$$, '23514', null,
  'cannot be observed in more sessions than were run');
select throws_ok($$insert into public.research_insights (kind, title, summary, source_type, source_ref, evidence_type, hypothesis_outcome) values ('finding', 't', 's', 'interview', 'S1', 'observed', 'confirmed')$$, '23514', null,
  'only hypotheses carry a hypothesis outcome');
select throws_ok($$insert into public.research_insights (title, summary, source_type, evidence_type, decision) values ('t', 's', 'interview', 'observed', 'wont_do')$$, '23514', null,
  'a won''t-do decision needs a reason');
select throws_ok($$insert into public.research_insights (title, summary, source_type, evidence_type, status) values ('t', 's', 'interview', 'observed', 'wont_fix')$$, '23514', null,
  'status wont_fix must match a wont_do decision');
select throws_ok($$insert into public.research_insights (title, summary, source_type, evidence_type) values ('Call jane.doe@example.com', 's', 'interview', 'observed')$$, '22023', null,
  'an email address in the title is rejected');
select throws_ok($$insert into public.research_insights (title, summary, source_type, evidence_type, evidence) values ('t', 's', 'interview', 'observed', 'said to mail bob+x@mail.co.uk')$$, '22023', null,
  'an email address in the evidence is rejected');
select throws_ok($$update public.research_insights set summary = 'ping a.b@c.io' where id = '20000000-0000-0000-0000-000000000001'$$, '22023', null,
  'the email guard also applies to updates');
select lives_ok($$insert into public.research_insights (title, summary, source_type, evidence_type) values ('Handle @mentions', 'Users type @ in notes; no address here.', 'interview', 'observed')$$,
  'a plain @ is not mistaken for an email');

select lives_ok($$update public.research_insights set status = 'planned', decision = 'do', summary = 'confidential wording' where id = '20000000-0000-0000-0000-000000000002'$$,
  'staff can move a finding through triage');
select pg_temp.act_admin();
select ok((select changes -> 'summary' ->> 'changed' = 'true' and changes::text not like '%confidential wording%'
             from public.research_audit where entity = 'insight' and entity_id = '20000000-0000-0000-0000-000000000002' and action = 'update' order by id desc limit 1),
  'audit records that the summary changed without copying it');
select ok((select changes -> 'status' ->> 'to' = 'planned' from public.research_audit
             where entity = 'insight' and entity_id = '20000000-0000-0000-0000-000000000002' and action = 'update' order by id desc limit 1),
  'audit records non-text changes with from/to');
select ok((select changes::text not like '%Two of five participants%' and changes::text not like '%Status button is missed%'
             from public.research_audit where entity = 'insight' and entity_id = '20000000-0000-0000-0000-000000000002' and action = 'create'),
  'the create audit row holds no free text');

-- ------------------------------------------------- tags / areas are searchable --
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select is((select count(*)::int from public.research_insights where tags @> '{gloves}'), 1, 'filter by tag');
select is((select count(*)::int from public.research_insights where feature_areas && '{dispatch,dashboard}'), 2, 'filter by linked feature areas');

-- ----------------------------------------------- recruiting consent (account level) --
select throws_ok($$insert into public.research_recruit_consents (tenant_id, status, scope) values ('00000000-0000-0000-0000-0000000000e2', 'granted', '{interview}')$$, '23514', null,
  'granted needs evidence of where the agreement lives');
select throws_ok($$insert into public.research_recruit_consents (tenant_id, status, evidence) values ('00000000-0000-0000-0000-0000000000e2', 'granted', 'signed form')$$, '23514', null,
  'granted needs a scope');
select throws_ok($$insert into public.research_recruit_consents (tenant_id, scope) values ('00000000-0000-0000-0000-0000000000e2', '{phone_marketing}')$$, '23514', null,
  'scope is limited to interview, usability_session, survey');
select throws_ok($$insert into public.research_recruit_consents (tenant_id) values (gen_random_uuid())$$, 'P0002', null, 'unknown tenant');

select lives_ok($$insert into public.research_recruit_consents (tenant_id, status, scope, evidence, granted_at, recorded_by)
  values ('00000000-0000-0000-0000-0000000000e2', 'granted', '{interview,survey}', 'reply stored in support tool', '2000-01-01', gen_random_uuid())$$,
  'staff records a grant');
select pg_temp.act_admin();
select ok((select granted_at > now() - interval '1 minute' and recorded_by = '00000000-0000-0000-0000-0000000000e1'
            from public.research_recruit_consents where tenant_id = '00000000-0000-0000-0000-0000000000e2'),
  'timestamps and recorder are server-set; a forged granted_at / recorded_by is overwritten');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select lives_ok($$insert into public.research_recruit_consents (tenant_id, status) values ('00000000-0000-0000-0000-0000000000e3', 'declined')$$, 'a decline is recorded');
select throws_ok($$insert into public.research_recruit_consents (tenant_id) values ('00000000-0000-0000-0000-0000000000e2')$$, '23505', null, 'one record per account');
select throws_ok($$update public.research_recruit_consents set tenant_id = '00000000-0000-0000-0000-0000000000e4' where tenant_id = '00000000-0000-0000-0000-0000000000e2'$$, '22023', null,
  'a record cannot be moved to another tenant');

select is((select count(*)::int from public.staff_list_research_recruitable('interview')), 1, 'only the account that granted interview contact is recruitable');
select is((select tenant_id from public.staff_list_research_recruitable('survey')), '00000000-0000-0000-0000-0000000000e2'::uuid, 'granted scope survey includes tenant A');
select is((select count(*)::int from public.staff_list_research_recruitable('usability_session')), 0, 'a scope that was not granted returns nobody');
select throws_ok($$select * from public.staff_list_research_recruitable('newsletter')$$, '22023', null, 'unknown scope is rejected');

update public.research_recruit_consents set status = 'revoked' where tenant_id = '00000000-0000-0000-0000-0000000000e2';
select is((select count(*)::int from public.staff_list_research_recruitable('interview')), 0, 'revoking consent removes the account from the recruiting list at once');
select pg_temp.act_admin();
select ok(exists (select 1 from public.research_audit where entity = 'recruit_consent' and action = 'update' and changes -> 'status' ->> 'to' = 'revoked'),
  'the revocation is audited');

-- ---------------------------------------------------------- delete (withdrawal) --
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
delete from public.research_insights where id = '20000000-0000-0000-0000-000000000002';
select pg_temp.act_admin();
select ok(exists (select 1 from public.research_audit where entity = 'insight' and entity_id = '20000000-0000-0000-0000-000000000002' and action = 'delete'),
  'a deleted insight leaves an audit row without its content');
select ok(NOT exists (select 1 from public.research_audit where entity_id = '20000000-0000-0000-0000-000000000002' and changes::text like '%gloves%' and action = 'delete'),
  'the delete audit row holds no tags or text');

-- -------------------------------------------------- non-staff and anon are locked out --
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select is((select count(*)::int from public.research_insights), 0, 'a customer sees no insights');
select is((select count(*)::int from public.research_recruit_consents), 0, 'a customer cannot see its own (or any) recruiting record');
select is((select count(*)::int from public.research_audit), 0, 'a customer sees no research audit rows');
select throws_ok($$insert into public.research_insights (title, summary, source_type, evidence_type) values ('t', 's', 'interview', 'observed')$$, '42501', null, 'a customer cannot insert an insight');
select throws_ok($$insert into public.research_recruit_consents (tenant_id, status, scope, evidence) values ('00000000-0000-0000-0000-0000000000e2', 'granted', '{interview}', 'me')$$, '42501', null,
  'a customer cannot grant itself into the recruiting list');
select lives_ok($$update public.research_insights set status = 'verified'$$, 'a customer update is a silent no-op under RLS');
select lives_ok($$delete from public.research_insights$$, 'a customer delete is a silent no-op under RLS');
select throws_ok($$select * from public.staff_list_research_recruitable('interview')$$, '42501', null, 'a customer cannot call the recruiting RPC');
select throws_ok($$insert into public.research_audit (entity, entity_id, action) values ('insight', gen_random_uuid(), 'create')$$, '42501', null, 'a customer cannot forge audit rows');

select pg_temp.act_admin();
select is((select count(*)::int from public.research_insights where title = 'Owners skip the setup checklist' and status = 'new'), 1,
  'the customer''s update/delete changed nothing');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select throws_ok($$insert into public.research_audit (entity, entity_id, action) values ('insight', gen_random_uuid(), 'create')$$, '42501', null, 'even staff cannot write the audit table directly');

select pg_temp.act_anon();
select throws_ok($$select * from public.research_insights$$, '42501', null, 'anon has no table access');
select throws_ok($$select * from public.research_recruit_consents$$, '42501', null, 'anon has no consent table access');
select throws_ok($$select * from public.staff_list_research_recruitable('interview')$$, '42501', null, 'anon cannot call the recruiting RPC');

select pg_temp.act_admin();
select * from finish();
rollback;
