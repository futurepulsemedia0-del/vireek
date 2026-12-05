-- Proof Ledger auditor export: audit table (pgTAP). Run with:  supabase test db
-- Migration under test: 20290312000000_proof_export_audit.sql
-- STATUS: written without access to Postgres, NOT RUN. Assumes results_plan_rule_versions('rp-rules-v1') exists (seeded by 20280402000000).
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000e0a01', 'owner@pea.test'),
  ('00000000-0000-0000-0000-0000000e0a02', 'other@pea.test');

select ok((select relrowsecurity from pg_class where oid = 'public.proof_export_audit'::regclass), 'RLS on');
select ok(not has_table_privilege('authenticated', 'public.proof_export_audit', 'insert'), 'authenticated cannot insert');
select ok(not has_table_privilege('authenticated', 'public.proof_export_audit', 'update'), 'authenticated cannot update');
select ok(not has_table_privilege('authenticated', 'public.proof_export_audit', 'delete'), 'authenticated cannot delete');
select ok(not has_table_privilege('anon', 'public.proof_export_audit', 'select'), 'anon cannot read');

insert into public.proof_export_audit (id, user_id, requested_by) values
  ('00000000-0000-0000-0000-00000000aa01', '00000000-0000-0000-0000-0000000e0a01', '00000000-0000-0000-0000-0000000e0a01');

select is((select status from public.proof_export_audit where id = '00000000-0000-0000-0000-00000000aa01'), 'started', 'new rows start as started');

-- started -> completed once
select lives_ok($$update public.proof_export_audit set status = 'completed', completed_at = now(), row_count = 3,
  rows_sha256 = repeat('a', 64), head_hash = repeat('b', 64) where id = '00000000-0000-0000-0000-00000000aa01'$$, 'started -> completed is allowed');
select throws_ok($$update public.proof_export_audit set row_count = 99 where id = '00000000-0000-0000-0000-00000000aa01'$$, '42501', null, 'completed rows are frozen');
select throws_ok($$delete from public.proof_export_audit where id = '00000000-0000-0000-0000-00000000aa01'$$, '42501', null, 'completed rows cannot be deleted');
select throws_ok($$insert into public.proof_export_audit (user_id, requested_by, rows_sha256) values ('00000000-0000-0000-0000-0000000e0a01', '00000000-0000-0000-0000-0000000e0a01', 'not-a-hash')$$, '23514', null, 'bad hash format rejected');
select throws_ok($$insert into public.proof_export_audit (user_id, requested_by, status) values ('00000000-0000-0000-0000-0000000e0a01', '00000000-0000-0000-0000-0000000e0a01', 'completed')$$, '23514', null, 'completed requires completed_at');

-- tenant isolation: another account sees nothing
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000e0a02","role":"authenticated"}', true);
select is((select count(*)::int from public.proof_export_audit), 0, 'other tenant sees no export audit rows');
reset role;

-- account erasure cascade is allowed (trigger depth > 1)
select lives_ok($$delete from public.profiles where id = '00000000-0000-0000-0000-0000000e0a01'$$, 'erasing the account removes its audit rows via cascade');
select is((select count(*)::int from public.proof_export_audit), 0, 'no orphan audit rows remain');
select * from finish();
rollback;
