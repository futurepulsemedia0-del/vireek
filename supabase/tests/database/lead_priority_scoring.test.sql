-- Lead priority scoring: RLS posture (pgTAP). Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

select is((select relrowsecurity from pg_class where oid = 'public.lead_priority_scores'::regclass), true, 'scores: RLS on');
select is((select relrowsecurity from pg_class where oid = 'public.lead_scoring_settings'::regclass), true, 'settings: RLS on');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('lead_priority_scores', 'lead_scoring_settings') and cmd <> 'SELECT'), 0, 'no client write policies (service role only)');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename in ('lead_priority_scores', 'lead_scoring_settings') and cmd = 'SELECT' and qual ilike '%get_account_owner_id%'), 2, 'both SELECT policies are tenant-scoped');

select has_index('public', 'lead_priority_scores', 'idx_lead_priority_scores_user_score', 'ranking index exists');

select * from finish();
rollback;
