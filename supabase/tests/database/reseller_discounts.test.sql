-- Reseller discounts (pgTAP): catalog + privileges, seeds ship empty/inactive, constraints, staff-only governance,
-- price-floor enforcement in reseller_compute_quote(), audit trail append-only, staff-only RLS.
-- Migration under test: 20290312000200_reseller_discounts.sql
-- Run with:  supabase test db        (NOT RUN in the authoring environment: no Postgres was available)
-- The numbers below are test fixtures only. They are NOT Vireek's margins (those are TODO(owner)).
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- ---------------------------------------------------------------- fixtures --
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000e0a01', 'staff@rd.test'),
  ('00000000-0000-0000-0000-0000000e0c01', 'tenant@rd.test');
insert into public.profiles (id, role) values
  ('00000000-0000-0000-0000-0000000e0a01', 'owner'),
  ('00000000-0000-0000-0000-0000000e0c01', 'owner')
on conflict (id) do nothing;
update public.profiles set is_staff = true where id = '00000000-0000-0000-0000-0000000e0a01';

create or replace function pg_temp.claim_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

-- --------------------------------------------------------------- catalog ----
select ok((select relrowsecurity from pg_class where oid = 'public.reseller_discounts'::regclass), 'discounts: RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.reseller_discount_audit'::regclass), 'audit: RLS enabled');
select is((select count(*)::int from pg_policies where tablename in ('reseller_discounts','reseller_discount_audit') and cmd <> 'SELECT'), 0,
          'no client write policy on either table');
select ok(not has_table_privilege('authenticated', 'public.reseller_discounts', 'insert'), 'authenticated cannot insert');
select ok(not has_table_privilege('authenticated', 'public.reseller_discounts', 'update'), 'authenticated cannot update');
select ok(not has_table_privilege('authenticated', 'public.reseller_discounts', 'delete'), 'authenticated cannot delete');
select ok(not has_table_privilege('anon', 'public.reseller_discounts', 'select'), 'anon cannot read margins');
select ok(not has_table_privilege('anon', 'public.reseller_discount_audit', 'select'), 'anon cannot read the audit');
select ok(not has_function_privilege('anon', 'public.reseller_compute_quote(text,bigint,bigint)', 'execute'), 'anon cannot quote');
select ok(not has_function_privilege('anon', 'public.staff_reseller_set_discount(text,jsonb,text)', 'execute'), 'anon cannot set discounts');
select ok(has_function_privilege('service_role', 'public.reseller_compute_quote(text,bigint,bigint)', 'execute'), 'service_role can quote');

-- ----------------------------------------------------------------- seeds ----
select is((select count(*)::int from public.reseller_discounts where tier in ('agency', 'reseller')), 2, 'two tiers seeded');
select is((select count(*)::int from public.reseller_discounts
            where tier in ('agency', 'reseller') and (active or margin_pct is not null or floor_pct_of_list is not null)), 0,
          'seeded tiers are inactive and carry no numbers');
select is(public.reseller_compute_quote('agency', 10000) ->> 'reason', 'inactive', 'a seeded tier cannot produce a quote');

-- ------------------------------------------------------------ constraints ---
select throws_ok($$update public.reseller_discounts set active = true where tier = 'agency'$$, '23514', null,
                 'cannot activate without margin and floor');
select throws_ok($$update public.reseller_discounts set margin_pct = 40, floor_pct_of_list = 61 where tier = 'agency'$$, '23514', null,
                 'floor above the margin price is refused');
select throws_ok($$update public.reseller_discounts set margin_pct = 100 where tier = 'agency'$$, '23514', null, 'margin of 100% is refused');
select throws_ok($$update public.reseller_discounts set margin_pct = -1 where tier = 'agency'$$, '23514', null, 'negative margin is refused');
select throws_ok($$update public.reseller_discounts set floor_pct_of_list = 0 where tier = 'agency'$$, '23514', null, 'floor of 0% is refused');
select throws_ok($$insert into public.reseller_discounts (tier, label) values ('Bad Tier', 'x')$$, '23514', null, 'tier key format enforced');

-- ------------------------------------------------------- governance (staff) --
select pg_temp.claim_as('00000000-0000-0000-0000-0000000e0c01');
select throws_ok($$select public.staff_reseller_set_discount('agency', '{"margin_pct": 20}', 'tenant trying to set it')$$, '42501', null,
                 'non-staff cannot set discounts');
select throws_ok($$select public.reseller_compute_quote('agency', 10000)$$, '42501', null, 'non-staff cannot read quotes (margins stay private)');

select pg_temp.claim_as('00000000-0000-0000-0000-0000000e0a01');
select throws_ok($$select public.staff_reseller_set_discount('agency', '{"margin_pct": 20}', 'short')$$, '22023', null, 'reason of 10+ chars required');
select throws_ok($$select public.staff_reseller_set_discount('agency', '{"margn_pct": 20}', 'typo in the field name')$$, '22023', null, 'unknown patch field refused');
select throws_ok($$select public.staff_reseller_set_discount('agency', '[]', 'patch is not an object')$$, '22023', null, 'patch must be an object');
select throws_ok($$select public.staff_reseller_set_discount('agency', '{"active": true}', 'activate without numbers')$$, '23514', null,
                 'activating without numbers is refused by the constraint');
select lives_ok($$select public.staff_reseller_set_discount('agency', '{"margin_pct": 20, "floor_pct_of_list": 70, "active": true}', 'test fixture numbers')$$,
                'staff sets numbers and activates');
select is((select margin_pct from public.reseller_discounts where tier = 'agency'), 20.00::numeric, 'margin stored');
select is((select count(*)::int from public.reseller_discount_audit where tier = 'agency' and op = 'UPDATE' and reason = 'test fixture numbers'
             and actor_id = '00000000-0000-0000-0000-0000000e0a01'), 1, 'change audited with actor and reason');

-- ------------------------------------------------------------------ quotes ---
select is(public.reseller_compute_quote('agency', 10000) ->> 'partner_price_cents', '8000', 'standard price = list less margin');
select is(public.reseller_compute_quote('agency', 10000) ->> 'floor_price_cents', '7000', 'floor = 70% of list');
select is(public.reseller_compute_quote('agency', 1001) ->> 'floor_price_cents', '701', 'floor rounds UP');
select is(public.reseller_compute_quote('agency', 10000, 7000) ->> 'partner_price_cents', '7000', 'requested price at the floor is accepted');
select is(public.reseller_compute_quote('agency', 10000, 6999) ->> 'reason', 'below_floor', 'requested price one cent under the floor is refused');
select is(public.reseller_compute_quote('agency', 10000, 10001) ->> 'reason', 'above_list', 'requested price above list is refused');
select is(public.reseller_compute_quote('agency', 0) ->> 'reason', 'invalid_input', 'zero list price refused');
select is(public.reseller_compute_quote('agency', 1000000001) ->> 'reason', 'invalid_input', 'list price over the ceiling refused');
select is(public.reseller_compute_quote('agency', 10000, 0) ->> 'reason', 'invalid_input', 'zero requested price refused');
select is(public.reseller_compute_quote(null, 10000) ->> 'reason', 'invalid_input', 'NULL tier refused');
select is(public.reseller_compute_quote('nope', 10000) ->> 'reason', 'unknown_tier', 'unknown tier refused');
select is(public.reseller_compute_quote('reseller', 10000) ->> 'reason', 'inactive', 'other seeded tier still inactive');

-- deactivation stops quoting; new tier through the RPC
select lives_ok($$select public.staff_reseller_set_discount('agency', '{"active": false}', 'pause the tier in test')$$, 'staff deactivates');
select is(public.reseller_compute_quote('agency', 10000) ->> 'reason', 'inactive', 'deactivated tier cannot quote');
select lives_ok($$select public.staff_reseller_set_discount('test_tier', '{"label": "Test", "margin_pct": 10, "floor_pct_of_list": 90, "active": true}', 'create a new tier in test')$$,
                'staff creates a new tier');
select is(public.reseller_compute_quote('test_tier', 10000) ->> 'partner_price_cents', '9000', 'new tier quotes');
select is((select count(*)::int from public.reseller_discount_audit where tier = 'test_tier' and op = 'INSERT'), 1, 'insert audited');

-- -------------------------------------------------- audit is append-only -----
select throws_ok($$update public.reseller_discount_audit set reason = 'edited'$$, '42501', null, 'audit rows cannot be updated');
select throws_ok($$delete from public.reseller_discount_audit$$, '42501', null, 'audit rows cannot be deleted');

-- ------------------------------------------------------------ RLS (staff) ----
set local role authenticated;
select pg_temp.claim_as('00000000-0000-0000-0000-0000000e0a01');
select ok((select count(*) from public.reseller_discounts) >= 3, 'staff can read the table');
select pg_temp.claim_as('00000000-0000-0000-0000-0000000e0c01');
select is((select count(*)::int from public.reseller_discounts), 0, 'a non-staff user reads no rows');
select is((select count(*)::int from public.reseller_discount_audit), 0, 'a non-staff user reads no audit rows');
reset role;

select * from finish();
rollback;
