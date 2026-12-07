-- Partner tiers (20290315000000) + attribution hardening (20290315000100).
-- NOT EXECUTED by the author (no Postgres / Supabase CLI in the authoring sandbox). Run with `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-0000000e1001', 'owner@pt.test',   now() - interval '90 days'),
  ('00000000-0000-0000-0000-0000000e1002', 'member@pt.test',  now() - interval '90 days'),
  ('00000000-0000-0000-0000-0000000e1003', 'staff1@pt.test',  now() - interval '90 days'),
  ('00000000-0000-0000-0000-0000000e1004', 'staff2@pt.test',  now() - interval '90 days'),
  ('00000000-0000-0000-0000-0000000e1005', 'owner2@pt.test',  now() - interval '90 days'),
  ('00000000-0000-0000-0000-0000000e1011', 'newuser@pt.test', now() - interval '5 minutes'),
  ('00000000-0000-0000-0000-0000000e1012', 'olduser@pt.test', now() - interval '30 days'),
  ('00000000-0000-0000-0000-0000000e1013', 'paying@pt.test',  now() - interval '5 minutes'),
  ('00000000-0000-0000-0000-0000000e1014', 'stale@pt.test',   now() - interval '5 minutes'),
  ('00000000-0000-0000-0000-0000000e1015', 'conv@pt.test',    now() - interval '60 days');
insert into public.profiles (id) values
  ('00000000-0000-0000-0000-0000000e1003'), ('00000000-0000-0000-0000-0000000e1004'),
  ('00000000-0000-0000-0000-0000000e1011'), ('00000000-0000-0000-0000-0000000e1012'),
  ('00000000-0000-0000-0000-0000000e1013'), ('00000000-0000-0000-0000-0000000e1014'),
  ('00000000-0000-0000-0000-0000000e1015')
on conflict (id) do nothing;
update public.profiles set is_staff = true where id in ('00000000-0000-0000-0000-0000000e1003', '00000000-0000-0000-0000-0000000e1004');
update public.profiles set subscription_status = 'active' where id = '00000000-0000-0000-0000-0000000e1013';

insert into public.partners (id, user_id, company_name, contact_name, contact_email, referral_code, status, approved_at) values
  ('00000000-0000-0000-0000-000000000e11', '00000000-0000-0000-0000-0000000e1001', 'PT A', 'A', 'a@pt.test', 'PTAAAAAA', 'approved', now() - interval '90 days'),
  ('00000000-0000-0000-0000-000000000e12', '00000000-0000-0000-0000-0000000e1005', 'PT B', 'B', 'b@pt.test', 'PTBBBBBB', 'approved', now() - interval '90 days');
insert into public.partner_members (partner_id, user_id, can_view_commissions)
  values ('00000000-0000-0000-0000-000000000e11', '00000000-0000-0000-0000-0000000e1002', false);

-- payouts for statements: approved (visible), calculated and void (not visible), another partner's (not visible)
insert into public.partner_payouts (id, partner_id, source, period_start, period_end, status, gross_cents, clawback_cents, net_cents, min_payout_cents, entry_count, approved_at, approved_by, statement) values
  ('00000000-0000-0000-0000-000000000e21', '00000000-0000-0000-0000-000000000e11', 'monthly', '2029-01-01', '2029-01-31', 'approved', 10000, 0, 10000, 5000, 1, now(), '00000000-0000-0000-0000-0000000e1003',
   '{"schema":1,"partner":{"company_name":"PT A","tier":"affiliate"},"agreement":{"id":"x","version":1,"revenue_share_pct":10,"term_months":12,"min_payout_cents":5000,"document_ref":"secret-doc"},"lines":[{"id":"l1","entry_type":"earn","earned_at":"2029-01-05T00:00:00Z","amount_cents":10000,"stripe_invoice_id":"in_secret"}]}'::jsonb),
  ('00000000-0000-0000-0000-000000000e22', '00000000-0000-0000-0000-000000000e11', 'monthly', '2029-02-01', '2029-02-28', 'calculated', 6000, 0, 6000, 5000, 1, null, null, '{}'::jsonb),
  ('00000000-0000-0000-0000-000000000e23', '00000000-0000-0000-0000-000000000e12', 'monthly', '2029-01-01', '2029-01-31', 'approved', 7000, 0, 7000, 5000, 1, now(), '00000000-0000-0000-0000-0000000e1003', '{}'::jsonb);

-- 1-2: seeded definitions are unconfirmed, with no requirement values (TODO(owner))
select is((select count(*)::int from public.partner_tier_definitions where config_status = 'todo_owner' and slug in ('affiliate', 'agency')), 2, 'both seeded tiers start as todo_owner');
select is((select count(*)::int from public.partner_tier_definitions where min_active_referrals is not null or min_active_mrr_cents is not null or min_tenure_days is not null or default_revenue_share_pct is not null), 0, 'no requirement value is pre-filled');

-- 3: the tier cannot be changed by plain SQL
select throws_ok($$update public.partners set tier = 'agency' where id = '00000000-0000-0000-0000-000000000e11'$$, '42501', null, 'direct tier update is rejected');

-- partner: unconfirmed tier cannot be requested
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000e1001"}';
select throws_ok($$select public.partner_request_tier_change('agency', 'I would like the agency tier please')$$, 'tier_guardrail: that tier is not available.', 'unconfirmed tier cannot be requested');

-- staff1 configures the tier
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000e1003"}';
select lives_ok($$select public.staff_upsert_partner_tier_definition('agency', 'Agency', 20, true, 'confirmed', 1, null, null, false, false, null, 'test config')$$, 'staff can confirm a tier definition');
select is((select count(*)::int from public.partner_tier_definition_audit where slug = 'agency'), 1, 'definition edit is audited');
select throws_ok($$select public.staff_upsert_partner_tier_definition('affiliate', 'Affiliate', 10, false, 'todo_owner', null, null, null, false, false, null, null)$$, 'tier_guardrail: partners are still on this tier; move them before deactivating it.', 'cannot deactivate a tier partners are on');

-- partner: requirements not met (no converted referral yet)
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000e1001"}';
select throws_ok($$select public.partner_request_tier_change('agency', 'I would like the agency tier please')$$, 'tier_guardrail: the requirements for that tier are not met yet.', 'unmet requirements block a partner request');

reset role;
insert into public.partner_referrals (partner_id, referred_user_id, status, mrr_cents) values
  ('00000000-0000-0000-0000-000000000e11', '00000000-0000-0000-0000-0000000e1015', 'converted', 19900);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000e1002"}';
select throws_ok($$select public.partner_request_tier_change('agency', 'Member trying to request a tier')$$, '42501', null, 'a member cannot request a tier change');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000e1001"}';
select is((select (public.partner_request_tier_change('agency', 'We now manage fifteen client accounts'))->>'status'), 'pending', 'owner can request once requirements are met');
select throws_ok($$select public.partner_request_tier_change('agency', 'Second request while one is pending')$$, 'tier_guardrail: a tier change request is already pending.', 'only one pending request per partner');
select is((select count(*)::int from public.partner_tier_change_requests), 1, 'owner sees only own requests');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000e1005"}';
select is((select count(*)::int from public.partner_tier_change_requests), 0, 'another partner sees none of them');

-- staff decisions
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000e1001"}';
select throws_ok($$select public.staff_decide_partner_tier_change(gen_random_uuid(), true, 'partner trying to approve')$$, '42501', null, 'a partner cannot decide');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000e1003"}';
select throws_ok($$select public.staff_decide_partner_tier_change((select id from public.partner_tier_change_requests limit 1), true, 'short')$$, 'tier_guardrail: a decision reason of 10 to 1000 characters is required.', 'a decision needs a real reason');
select is((select (public.staff_propose_partner_tier_change('00000000-0000-0000-0000-000000000e12', 'agency', 'Strategic partner, requirements overridden'))->>'override_requirements'), 'true', 'staff proposal below requirements is flagged as an override');
select throws_ok($$select public.staff_decide_partner_tier_change((select id from public.partner_tier_change_requests where initiated_by = 'staff'), true, 'approving my own proposal')$$, 'tier_guardrail: a different staff member must decide a request you made.', 'four eyes: the proposer cannot decide');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000e1004"}';
select is((select (public.staff_decide_partner_tier_change((select id from public.partner_tier_change_requests where initiated_by = 'partner'), true, 'Verified the managed accounts'))->>'status'), 'approved', 'a second staff member approves');
select is((select tier from public.partners where id = '00000000-0000-0000-0000-000000000e11'), 'agency', 'the tier moved only through the approved request');
select is((select commission_rate from public.partners where id = '00000000-0000-0000-0000-000000000e11'), 20::numeric, 'commission terms are untouched by a tier change');
select throws_ok($$select public.staff_decide_partner_tier_change((select id from public.partner_tier_change_requests where initiated_by = 'partner'), false, 'deciding twice must fail')$$, 'stale_tier_request: this request has already been decided.', 'a decided request cannot be decided again');

reset role;
select throws_ok($$update public.partner_tier_change_requests set status = 'pending', decided_at = null, decided_by = null, decision_reason = null where initiated_by = 'partner'$$, 'a decided tier change request is immutable', 'a decided request is immutable');
select throws_ok($$delete from public.partner_tier_change_requests$$, '42501', null, 'requests cannot be deleted');

-- partner-facing statements
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000e1001"}';
select is((select count(*)::int from jsonb_array_elements(public.partner_my_payouts())), 1, 'owner sees only the released payout (not calculated, not another partner''s)');
select is((public.partner_my_statement('00000000-0000-0000-0000-000000000e21')->'statement'->'lines'->0) ? 'stripe_invoice_id', false, 'Stripe invoice ids are stripped from the partner statement');
select is((public.partner_my_statement('00000000-0000-0000-0000-000000000e21')->'statement'->'agreement') ? 'document_ref', false, 'contract document reference is stripped');
select throws_ok($$select public.partner_my_statement('00000000-0000-0000-0000-000000000e22')$$, 'Statement not found.', 'an unreleased statement is not retrievable');
select throws_ok($$select public.partner_my_statement('00000000-0000-0000-0000-000000000e23')$$, 'Statement not found.', 'another partner''s statement is not retrievable');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000e1002"}';
select throws_ok($$select public.partner_my_payouts()$$, '42501', null, 'a member without commission rights gets no statements');
select ok((public.partner_my_tier()->'metrics') ? 'active_mrr_cents' = false, 'a member without commission rights does not see recurring revenue');

-- attribution hardening
reset role;
set local role anon;
select is((public.attribute_partner_referral('PTAAAAAA', '00000000-0000-0000-0000-0000000e1012'))->>'ok', 'false', 'a long-existing account cannot be attributed');
select is((public.attribute_partner_referral('PTAAAAAA', '00000000-0000-0000-0000-0000000e1013'))->>'ok', 'false', 'an account with an active subscription cannot be attributed');
select is((public.attribute_partner_referral('PTAAAAAA', '00000000-0000-0000-0000-0000000e1014', null, now() - interval '31 days'))->>'reason', 'expired', 'a click older than the window is refused');
select is((public.attribute_partner_referral('PTAAAAAA', '00000000-0000-0000-0000-0000000e1011', 'n@pt.test', now() - interval '2 days'))->>'ok', 'true', 'a brand-new account inside the window is attributed');
select is((public.attribute_partner_referral('PTBBBBBB', '00000000-0000-0000-0000-0000000e1011'))->>'ok', 'false', 'first touch wins: a second partner cannot take it over');

select * from finish();
rollback;
