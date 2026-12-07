-- Conflict-of-interest declarations: RLS, staff/reviewer gates, immutability, state machine,
-- idempotency, annual attestation and reminders (pgTAP). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'reviewer@coi.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'staff-b@coi.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'staff-c@coi.test'),
  ('00000000-0000-0000-0000-0000000000d1', 'tenant@coi.test');
insert into public.profiles (id, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'reviewer@coi.test', 'owner'),
  ('00000000-0000-0000-0000-0000000000b1', 'staff-b@coi.test', 'member'),
  ('00000000-0000-0000-0000-0000000000c1', 'staff-c@coi.test', 'member'),
  ('00000000-0000-0000-0000-0000000000d1', 'tenant@coi.test', 'owner');
update public.profiles set is_staff = true
 where id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1');

create temp table t_ids (k text primary key, id uuid);
grant all on t_ids to authenticated;

-- ---------- non-staff ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
select throws_ok(
  $$select public.coi_submit_declaration('financial_stake', 'Acme Supplies', 'I hold shares in Acme Supplies.')$$,
  '42501', 'staff only', 'non-staff cannot declare');

-- ---------- staff B declares ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
insert into t_ids select 'd1', public.coi_submit_declaration('financial_stake', 'Acme Supplies', 'I hold shares in Acme Supplies.');
select is((select status || '|' || (declared_on = current_date)::text from public.coi_declarations where id = (select id from t_ids where k = 'd1')),
  'pending_review|true', 'declaration is pending_review and dated by the server');
select is(public.coi_submit_declaration('financial_stake', 'Acme Supplies', 'I hold shares in Acme Supplies.'),
  (select id from t_ids where k = 'd1'), 'same-day identical resubmission is idempotent');
select is((select count(*)::int from public.coi_declarations where kind = 'interest'), 1, 'B sees own declaration only');
select throws_ok($$select public.coi_submit_declaration('financial_stake', 'Acme', 'too short')$$,
  '23514', null, 'description shorter than 10 characters is rejected');
select throws_ok($$select public.coi_review_declaration((select id from t_ids where k = 'd1'), 'cleared', null)$$,
  '42501', 'reviewer only', 'non-reviewer staff cannot review');

-- ---------- staff C (other person) ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select is((select count(*)::int from public.coi_declarations), 0, 'C cannot read B''s declaration');
select is((select count(*)::int from public.coi_declaration_events), 0, 'C cannot read B''s events');
select throws_ok($$select public.coi_withdraw_declaration((select id from t_ids where k = 'd1'))$$,
  'P0002', 'declaration not found', 'C cannot withdraw B''s declaration');

-- ---------- reviewer A ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select count(*)::int from public.coi_declarations where id = (select id from t_ids where k = 'd1')), 1, 'reviewer sees all declarations');
select throws_ok($$select public.coi_review_declaration((select id from t_ids where k = 'd1'), 'mitigation_required', null)$$,
  '22023', 'a note is required for this status', 'mitigation needs a note');
select lives_ok($$select public.coi_review_declaration((select id from t_ids where k = 'd1'), 'mitigation_required', 'Recuse from Acme vendor decisions.')$$,
  'reviewer sets mitigation_required');
select is((select status || '|' || self_reviewed::text from public.coi_declarations where id = (select id from t_ids where k = 'd1')),
  'mitigation_required|false', 'status moved, not self-reviewed');
select lives_ok($$select public.coi_review_declaration((select id from t_ids where k = 'd1'), 'cleared', null)$$,
  'mitigation_required -> cleared is allowed');
select throws_ok($$select public.coi_review_declaration((select id from t_ids where k = 'd1'), 'mitigated', 'x note')$$,
  '22023', null, 'cleared -> mitigated is an illegal move');

-- direct writes are denied for clients
select throws_ok($$update public.coi_declarations set status = 'cleared' where true$$, '42501', null, 'direct UPDATE denied');
select throws_ok($$delete from public.coi_declarations$$, '42501', null, 'direct DELETE denied');
select throws_ok($$insert into public.coi_declaration_events (declaration_id, actor_id, event, to_status)
  values ((select id from t_ids where k = 'd1'), '00000000-0000-0000-0000-0000000000a1', 'reviewed', 'cleared')$$,
  '42501', null, 'direct event INSERT denied');
select throws_ok($$select public.coi_send_due_reminders()$$, '42501', null, 'clients cannot run the reminder job');

-- reviewer declares and reviews their own item: flagged
insert into t_ids select 'd2', public.coi_submit_declaration('outside_employment', 'Beta Consulting', 'Weekend consulting for Beta Consulting.');
select public.coi_review_declaration((select id from t_ids where k = 'd2'), 'cleared', null);
select is((select self_reviewed from public.coi_declarations where id = (select id from t_ids where k = 'd2')), true,
  'self-review is stored as self_reviewed = true');

-- ---------- history visible to the declarant ----------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.coi_declaration_events), 3, 'B sees the 3 events of own declaration');

-- ---------- immutability even for privileged roles ----------
reset role;
select throws_ok($$update public.coi_declarations set description = 'Rewritten after the fact.' where id = (select id from t_ids where k = 'd1')$$,
  '42501', 'the substance of a declaration is immutable; submit a new one', 'substance cannot be edited');
select throws_ok($$delete from public.coi_declarations where id = (select id from t_ids where k = 'd1')$$,
  '42501', 'coi_declarations rows are never deleted; withdraw them', 'rows cannot be deleted');
select throws_ok($$update public.coi_declaration_events set note = 'x'$$,
  '42501', 'coi_declaration_events is append-only', 'events are append-only');

-- ---------- reminders (service role path) ----------
select public.coi_send_due_reminders();
select is((select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-0000000000b1' and type = 'coi_redeclaration'),
  1, 'staff without an attestation get a reminder');
select is((select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-0000000000d1' and type = 'coi_redeclaration'),
  0, 'non-staff get no reminder');
select is(public.coi_send_due_reminders(), 0, 'running the reminder job again sends nothing (14-day dedupe)');

-- ---------- annual attestation ----------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select state from public.coi_my_status()), 'never', 'no attestation yet -> never');
insert into t_ids select 'a1', public.coi_submit_attestation();
select is((select state from public.coi_my_status()), 'current', 'after attesting -> current');
select is((select due_on from public.coi_my_status()), current_date + 365, 'due date is one year after the attestation');
select is(public.coi_submit_attestation(), (select id from t_ids where k = 'a1'), 'attesting twice on one day is idempotent');
select throws_ok($$select public.coi_withdraw_declaration((select id from t_ids where k = 'a1'))$$,
  '22023', 'only declared interests can be withdrawn', 'an attestation cannot be withdrawn');

-- ---------- withdrawal is final ----------
select lives_ok($$select public.coi_withdraw_declaration((select id from t_ids where k = 'd1'), 'Sold the shares.')$$,
  'declarant can withdraw own declaration');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select throws_ok($$select public.coi_review_declaration((select id from t_ids where k = 'd1'), 'cleared', null)$$,
  '22023', null, 'a withdrawn declaration cannot be reviewed again');

select * from finish();
rollback;
