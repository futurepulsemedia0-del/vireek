-- Reputation platform CHECKs accept podium/birdeye (pgTAP). Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

select ok(exists (
  select 1 from pg_constraint where conname = 'review_connections_platform_v2'
    and conrelid = 'public.review_connections'::regclass
    and pg_get_constraintdef(oid) ilike '%podium%' and pg_get_constraintdef(oid) ilike '%birdeye%'
    and pg_get_constraintdef(oid) ilike '%google%'), 'review_connections platform CHECK allows podium + birdeye (google kept)');

select ok(exists (
  select 1 from pg_constraint where conname = 'reviews_platform_v2'
    and conrelid = 'public.reviews'::regclass
    and pg_get_constraintdef(oid) ilike '%podium%' and pg_get_constraintdef(oid) ilike '%birdeye%'
    and pg_get_constraintdef(oid) ilike '%facebook%'), 'reviews platform CHECK allows podium + birdeye (facebook kept)');

select is((select count(*)::int from pg_constraint
  where conrelid in ('public.review_connections'::regclass, 'public.reviews'::regclass)
    and contype = 'c' and pg_get_constraintdef(oid) ilike '%platform%' and pg_get_constraintdef(oid) not ilike '%podium%'),
  0, 'no stale 3-platform CHECK remains');

select has_column('public', 'reviews', 'origin_site', 'reviews.origin_site exists');

select is((select relrowsecurity from pg_class where oid = 'public.review_connection_credentials'::regclass), true, 'credentials table still has RLS on');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'review_connection_credentials'), 0, 'credentials table still has zero policies (service role only)');

select * from finish();
rollback;
