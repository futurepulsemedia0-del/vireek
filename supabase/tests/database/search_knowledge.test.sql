-- search_knowledge: tenant isolation, audience contract, privileges (pgTAP). Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- Rows are created as the table owner; user_id has no FK, so no auth.users rows are needed.
insert into public.knowledge_articles (id, user_id, title, summary, body, audience, status, embedding_stale) values
  ('b1111111-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-00000000000b', 'Cost floor',  'never quote below forty percent', 'internal margin note', 'team',     'published', false),
  ('b1111111-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-00000000000b', 'Warranty',    'two year parts warranty',        'warranty body',        'all',      'published', false),
  ('b1111111-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-00000000000b', 'Phone tone',  'speak slowly please',            'phone only style',     'ai',       'published', false),
  ('b1111111-0000-0000-0000-000000000004', 'bbbbbbbb-0000-0000-0000-00000000000b', 'Chat promo',  'written only promo',             'customer facing text', 'customer', 'published', false),
  ('b1111111-0000-0000-0000-000000000005', 'bbbbbbbb-0000-0000-0000-00000000000b', 'Draft thing', 'warranty draft',                 'draft body',           'all',      'draft',     false);

-- Audience contract
select is((select string_agg(audience, ',') from public.search_knowledge_articles('bbbbbbbb-0000-0000-0000-00000000000b', 'slowly', null, 'ai', 5)), 'ai', 'voice audience sees phone-only articles');
select is((select count(*)::int from public.search_knowledge_articles('bbbbbbbb-0000-0000-0000-00000000000b', 'slowly', null, 'customer', 5)), 0, 'written audience does not see phone-only articles');
select is((select string_agg(audience, ',') from public.search_knowledge_articles('bbbbbbbb-0000-0000-0000-00000000000b', 'promo', null, 'customer', 5)), 'customer', 'written audience sees customer articles');
select is((select count(*)::int from public.search_knowledge_articles('bbbbbbbb-0000-0000-0000-00000000000b', 'promo', null, 'ai', 5)), 0, 'voice audience does not see customer-only articles');
select is((select count(*)::int from public.search_knowledge_articles('bbbbbbbb-0000-0000-0000-00000000000b', 'margin', null, 'ai', 5)), 0, 'team articles never reach voice');
select is((select count(*)::int from public.search_knowledge_articles('bbbbbbbb-0000-0000-0000-00000000000b', 'margin', null, null, 5)), 0, 'NULL audience fails closed (no team articles)');
select is((select count(*)::int from public.search_knowledge_articles('bbbbbbbb-0000-0000-0000-00000000000b', 'draft', null, 'ai', 5)), 0, 'drafts are never returned');

-- Retrieval quality
select is((select match_mode from public.search_knowledge_articles('bbbbbbbb-0000-0000-0000-00000000000b', 'warranty parts', null, 'ai', 5) limit 1), 'lexical', 'strict match is tagged lexical');
select is((select match_mode from public.search_knowledge_articles('bbbbbbbb-0000-0000-0000-00000000000b', 'do you offer a warranty on parts?', null, 'ai', 5) limit 1), 'lexical_loose', 'natural question falls back to the loose query and is tagged');
select is((select count(*)::int from public.search_knowledge_articles('bbbbbbbb-0000-0000-0000-00000000000b', 'what time does the moon rise', null, 'ai', 5)), 0, 'unrelated question returns nothing');

-- Gap recording: tenant guard
set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-00000000000a';
select is(public.record_knowledge_gap('bbbbbbbb-0000-0000-0000-00000000000b', 'injected question', 'chat', null, 'weak_match', 0.1), null::uuid, 'signed-in user cannot record a gap for another tenant');
reset role;
select is((select count(*)::int from public.knowledge_gaps where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b'), 0, 'no gap row was created for the other tenant');

-- Gap recording: service role path and foreign call id
insert into public.calls (id, user_id) values ('cccccccc-0000-0000-0000-00000000000c', 'aaaaaaaa-0000-0000-0000-00000000000a');
reset request.jwt.claim.sub;
set local role service_role;
select isnt(public.record_knowledge_gap('bbbbbbbb-0000-0000-0000-00000000000b', 'real caller question', 'voice', 'cccccccc-0000-0000-0000-00000000000c', 'weak_match', 0.3), null::uuid, 'service role can record a gap');
reset role;
select is((select sample_call_id from public.knowledge_gaps where user_id = 'bbbbbbbb-0000-0000-0000-00000000000b' limit 1), null::uuid, 'a call id from another tenant is dropped');

-- Privileges
select ok(not has_function_privilege('anon', 'public.record_knowledge_gap(uuid,text,text,uuid,text,numeric)', 'execute'), 'anon cannot record gaps');
select ok(not has_function_privilege('anon', 'public.touch_knowledge_articles(uuid[])', 'execute') and not has_function_privilege('authenticated', 'public.knowledge_requeue_model_mismatch(text,uuid,integer)', 'execute'), 'anon cannot touch; authenticated cannot requeue');

select * from finish();
rollback;
