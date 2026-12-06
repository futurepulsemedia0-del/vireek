-- Run (needs the Vireek schema applied, incl. 20290315000000_ethics_reports.sql):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/database/ethics_reports.test.sql
-- Everything runs in one transaction and is rolled back. Prints "PASS: ..." per check; any failure aborts.
BEGIN;

CREATE FUNCTION pg_temp.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END; $$;

CREATE FUNCTION pg_temp.fails_with(stmt text, code text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE stmt; EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = code THEN RAISE NOTICE 'PASS: %', label; RETURN; END IF;
    RAISE EXCEPTION 'FAIL: % (got % / %)', label, SQLSTATE, SQLERRM;
  END;
  RAISE EXCEPTION 'FAIL: % (no error raised)', label;
END; $$;

CREATE FUNCTION pg_temp.as_user(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', uid)::text, true);
  SET LOCAL ROLE authenticated;
END; $$;

-- user n -> eeeeeeee-0000-0000-0000-<n>
CREATE FUNCTION pg_temp.uid(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('eeeeeeee-0000-0000-0000-' || lpad(to_hex(n), 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.h(c char) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT repeat(c::text, 64) $$;   -- fake sha256 hex
-- SECURITY DEFINER: the test looks ids up as the superuser even while it is acting as a client role.
CREATE FUNCTION pg_temp.rid(p_ref text) RETURNS uuid LANGUAGE sql SECURITY DEFINER AS $$ SELECT id FROM public.ethics_reports WHERE case_ref = p_ref $$;

-- fixtures: handlers 10 and 11 (staff), staff 12 (NOT a handler), 13 = handler row but NOT staff, 14 = plain user
INSERT INTO auth.users (id, email) SELECT pg_temp.uid(n), 'u' || n || '@vireek.test' FROM generate_series(10, 14) n;
INSERT INTO profiles (id, email, is_staff) VALUES
  (pg_temp.uid(10), 'u10@vireek.test', true), (pg_temp.uid(11), 'u11@vireek.test', true),
  (pg_temp.uid(12), 'u12@vireek.test', true), (pg_temp.uid(13), 'u13@vireek.test', false),
  (pg_temp.uid(14), 'u14@vireek.test', false)
ON CONFLICT (id) DO UPDATE SET is_staff = EXCLUDED.is_staff;

-- 0. fail closed: with no handler the channel is closed and nothing is stored ---------------------------------------
SET LOCAL ROLE service_role;
SELECT pg_temp.ok(NOT public.ethics_channel_open(), 'channel is closed while no handler exists');
SELECT pg_temp.fails_with($$SELECT public.ethics_submit_report('fraud','x twenty characters long text',NULL,NULL,NULL,true,NULL,NULL,pg_temp.h('a'))$$,
  'P0001', 'submit is refused when nobody can read reports');
RESET ROLE;
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_reports) = 0, 'refused submit stored nothing');

INSERT INTO public.ethics_report_handlers (user_id) VALUES (pg_temp.uid(10)), (pg_temp.uid(11)), (pg_temp.uid(13));
SET LOCAL ROLE service_role;
SELECT pg_temp.ok(public.ethics_channel_open(), 'channel opens once a staff handler exists');
RESET ROLE;
-- a handler row whose user is not staff does not count
DELETE FROM public.ethics_report_handlers WHERE user_id IN (pg_temp.uid(10), pg_temp.uid(11));
SET LOCAL ROLE service_role;
SELECT pg_temp.ok(NOT public.ethics_channel_open(), 'a non-staff handler row does not open the channel');
RESET ROLE;
INSERT INTO public.ethics_report_handlers (user_id) VALUES (pg_temp.uid(10)), (pg_temp.uid(11));

-- 1. RLS on, no policies, no client privileges ------------------------------------------------------------------------
SELECT pg_temp.ok((SELECT bool_and(c.relrowsecurity) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname = 'public' AND c.relname IN ('ethics_reports','ethics_report_events','ethics_report_handlers','ethics_channel_policy','ethics_purge_log')),
                  'RLS is enabled on all five ethics tables');
SELECT pg_temp.ok((SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename LIKE 'ethics\_%') = 0, 'no client policies exist (default deny)');
SELECT pg_temp.ok(NOT has_table_privilege('authenticated', 'public.ethics_reports', 'SELECT')
              AND NOT has_table_privilege('anon', 'public.ethics_reports', 'SELECT')
              AND NOT has_table_privilege('authenticated', 'public.ethics_reports', 'INSERT')
              AND NOT has_table_privilege('authenticated', 'public.ethics_report_events', 'SELECT')
              AND NOT has_table_privilege('authenticated', 'public.ethics_report_handlers', 'INSERT'), 'clients hold no table privileges');

-- 2. intake via service_role ---------------------------------------------------------------------------------------------
SET LOCAL ROLE service_role;
SELECT set_config('test.ref_anon', public.ethics_submit_report('data_misuse', 'An export of customer data was run without a business reason.',
  'someone in support', 'last week', 'employee', true, 'Should Be Dropped', 'dropped@example.test', pg_temp.h('a')), true);
SELECT set_config('test.ref_named', public.ethics_submit_report('harassment', 'Repeated unwelcome comments in the team channel.',
  NULL, NULL, 'contractor', false, 'Reporter Name', 'reporter@example.test', pg_temp.h('b')), true);
SELECT set_config('test.ref_third', public.ethics_submit_report('other', 'Third report used for the recusal and purge checks.',
  NULL, NULL, NULL, true, NULL, NULL, pg_temp.h('c')), true);
RESET ROLE;
SELECT pg_temp.ok(current_setting('test.ref_anon') ~ '^SU-[0-9A-F]{8}$', 'case reference has the documented shape');
SELECT pg_temp.ok((SELECT reporter_name IS NULL AND reporter_contact IS NULL AND is_anonymous FROM public.ethics_reports WHERE case_ref = current_setting('test.ref_anon')),
                  'anonymous report keeps no name and no contact even when they were supplied');
SELECT pg_temp.ok((SELECT NOT is_anonymous AND reporter_contact = 'reporter@example.test' FROM public.ethics_reports WHERE case_ref = current_setting('test.ref_named')),
                  'identified report keeps the contact');
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_report_events WHERE event = 'submitted' AND actor_kind = 'system') = 3, 'each submit logs one system event');
SET LOCAL ROLE service_role;
SELECT pg_temp.ok((SELECT array_agg(e ORDER BY e) FROM public.ethics_handler_emails() e) = ARRAY['u10@vireek.test','u11@vireek.test'], 'handler addresses: active staff handlers only (non-staff row excluded)');
RESET ROLE;

SELECT pg_temp.fails_with($$INSERT INTO public.ethics_reports (case_ref,category,description,is_anonymous,reporter_token_hash)
  VALUES ('SU-0000000A','fraud','twenty characters of text',false,pg_temp.h('d'))$$, '23514', 'identified report without a contact is rejected');
SELECT pg_temp.fails_with($$INSERT INTO public.ethics_reports (case_ref,category,description,is_anonymous,reporter_name,reporter_token_hash)
  VALUES ('SU-0000000B','fraud','twenty characters of text',true,'Name',pg_temp.h('d'))$$, '23514', 'anonymous report cannot carry a name');
SELECT pg_temp.fails_with($$INSERT INTO public.ethics_reports (case_ref,category,description,is_anonymous,reporter_token_hash)
  VALUES ('SU-0000000C','fraud','too short',true,pg_temp.h('d'))$$, '23514', 'description under 20 characters is rejected');
SELECT pg_temp.fails_with($$INSERT INTO public.ethics_reports (case_ref,category,description,is_anonymous,reporter_token_hash)
  VALUES ('SU-0000000D','not-a-category','twenty characters of text',true,pg_temp.h('d'))$$, '23514', 'unknown category is rejected');
SELECT pg_temp.fails_with($$INSERT INTO public.ethics_reports (case_ref,category,description,is_anonymous,reporter_token_hash)
  VALUES ('SU-0000000E','fraud','twenty characters of text',true,'not-a-hash')$$, '23514', 'token hash must be 64 hex characters');
SELECT pg_temp.fails_with($$INSERT INTO public.ethics_reports (case_ref,category,description,is_anonymous,reporter_token_hash)
  VALUES ('lower-case','fraud','twenty characters of text',true,pg_temp.h('d'))$$, '23514', 'case reference shape is enforced');

-- 3. reporter status: reference + access code only, no case content ---------------------------------------------------
SET LOCAL ROLE service_role;
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_reporter_status(current_setting('test.ref_anon'), pg_temp.h('a'))) = 1, 'status lookup works with the right code');
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_reporter_status(current_setting('test.ref_anon'), pg_temp.h('b'))) = 0, 'status lookup with the wrong code returns nothing');
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_reporter_status('SU-FFFFFFFF', pg_temp.h('a'))) = 0, 'status lookup with an unknown reference returns nothing');
RESET ROLE;
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM pg_proc p, unnest(p.proargnames) AS n
                                WHERE p.proname = 'ethics_reporter_status' AND n IN ('description','reporter_contact','reporter_name','people_involved','category','case_ref')),
                  'status lookup exposes no description, name, contact, people or category');

-- 4. clients and non-handlers are locked out ----------------------------------------------------------------------------
SELECT pg_temp.as_user(pg_temp.uid(10));
SELECT pg_temp.fails_with($$SELECT * FROM public.ethics_reports$$, '42501', 'handler cannot SELECT the table directly');
SELECT pg_temp.fails_with($$INSERT INTO public.ethics_reports (case_ref,category,description,is_anonymous,reporter_token_hash)
  VALUES ('SU-0000000F','fraud','twenty characters of text',true,'0000000000000000000000000000000000000000000000000000000000000000')$$, '42501', 'handler cannot forge a report');
SELECT pg_temp.fails_with($$SELECT public.ethics_submit_report('fraud','twenty characters of text',NULL,NULL,NULL,true,NULL,NULL,pg_temp.h('z'))$$, '42501', 'client cannot call the intake RPC');
SELECT pg_temp.fails_with($$SELECT public.ethics_reporter_status('SU-00000000', pg_temp.h('a'))$$, '42501', 'client cannot call the reporter-status RPC');
SELECT pg_temp.fails_with($$SELECT public.ethics_purge_report(gen_random_uuid())$$, '42501', 'client cannot purge');
SELECT pg_temp.fails_with($$SELECT public.ethics_channel_open()$$, '42501', 'client cannot probe the channel state');
SELECT pg_temp.fails_with($$SELECT public.ethics_handler_emails()$$, '42501', 'client cannot read handler addresses');
RESET ROLE;
SELECT pg_temp.as_user(pg_temp.uid(12));
SELECT pg_temp.fails_with($$SELECT * FROM public.ethics_list_reports()$$, '42501', 'staff who is not a handler cannot list reports');
SELECT pg_temp.fails_with($$SELECT public.ethics_get_report(pg_temp.rid(current_setting('test.ref_anon')))$$, '42501', 'staff who is not a handler cannot read a report');
RESET ROLE;
SELECT pg_temp.as_user(pg_temp.uid(13));
SELECT pg_temp.fails_with($$SELECT * FROM public.ethics_list_reports()$$, '42501', 'handler row without is_staff is not a handler');
RESET ROLE;
SELECT pg_temp.as_user(pg_temp.uid(14));
SELECT pg_temp.fails_with($$SELECT * FROM public.ethics_list_reports()$$, '42501', 'plain user cannot list reports');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT pg_temp.fails_with($$SELECT * FROM public.ethics_list_reports()$$, '42501', 'anon cannot list reports');
RESET ROLE;

-- 5. handler reads: list without content, get with content and an audit event --------------------------------------------
SELECT pg_temp.as_user(pg_temp.uid(10));
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_list_reports()) = 3, 'handler lists all three reports');
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_list_reports('closed')) = 0, 'status filter works');
SELECT pg_temp.fails_with($$SELECT * FROM public.ethics_list_reports('bogus')$$, '22023', 'invalid status filter is rejected');
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_list_reports(NULL, 1000, 0)) = 3, 'oversized limit is clamped, not an error');
SELECT pg_temp.ok((SELECT ack_due_at IS NULL FROM public.ethics_list_reports() LIMIT 1), 'no deadline is invented while the policy is unset');
SELECT pg_temp.ok((public.ethics_get_report(pg_temp.rid(current_setting('test.ref_named'))) ->> 'reporter_contact') = 'reporter@example.test', 'handler can read an identified reporter contact');
RESET ROLE;
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_report_events WHERE event = 'viewed' AND actor_id = pg_temp.uid(10)) = 1, 'a view by a handler is logged');

-- 6. deadlines come from the policy only -------------------------------------------------------------------------------------
UPDATE public.ethics_channel_policy SET ack_days = 7;
SELECT pg_temp.as_user(pg_temp.uid(10));
SELECT pg_temp.ok((SELECT bool_and(ack_due_at = created_at + interval '7 days') FROM public.ethics_list_reports()), 'ack_due_at = created_at + policy days');
RESET ROLE;
UPDATE public.ethics_channel_policy SET ack_days = NULL;

-- 7. workflow: received -> acknowledged -> in_review -> closed -------------------------------------------------------------------
SELECT pg_temp.as_user(pg_temp.uid(10));
SELECT pg_temp.fails_with(format($$SELECT public.ethics_transition_report(%L, 'in_review', 'skipping acknowledgement')$$, pg_temp.rid(current_setting('test.ref_anon'))), '55000', 'cannot skip acknowledgement');
SELECT pg_temp.fails_with(format($$SELECT public.ethics_transition_report(%L, 'closed', 'closing straight away', 'out_of_scope')$$, pg_temp.rid(current_setting('test.ref_anon'))), '55000', 'cannot close an unacknowledged case');
SELECT pg_temp.fails_with(format($$SELECT public.ethics_transition_report(%L, 'acknowledged', 'short')$$, pg_temp.rid(current_setting('test.ref_anon'))), '22023', 'a note of at least 10 characters is required');
SELECT pg_temp.fails_with(format($$SELECT public.ethics_transition_report(%L, 'archived', 'a valid note here')$$, pg_temp.rid(current_setting('test.ref_anon'))), '22023', 'unknown target status is rejected');
SELECT pg_temp.ok(public.ethics_transition_report(pg_temp.rid(current_setting('test.ref_anon')), 'acknowledged', 'Receipt confirmed to the reporter.') = 'acknowledged', 'acknowledge');
SELECT pg_temp.fails_with(format($$SELECT public.ethics_transition_report(%L, 'acknowledged', 'acknowledging a second time')$$, pg_temp.rid(current_setting('test.ref_anon'))), '55000', 'cannot acknowledge twice');
SELECT pg_temp.fails_with(format($$SELECT public.ethics_transition_report(%L, 'in_review', 'a valid note here', 'substantiated')$$, pg_temp.rid(current_setting('test.ref_anon'))), '22023', 'outcome is only accepted when closing');
SELECT pg_temp.ok(public.ethics_transition_report(pg_temp.rid(current_setting('test.ref_anon')), 'in_review', 'Investigator assigned, independent of the subject.') = 'in_review', 'start review');
SELECT pg_temp.fails_with(format($$SELECT public.ethics_transition_report(%L, 'closed', 'closing without outcome')$$, pg_temp.rid(current_setting('test.ref_anon'))), '22023', 'closing requires an outcome');
SELECT pg_temp.fails_with(format($$SELECT public.ethics_transition_report(%L, 'closed', 'closing with a bad outcome', 'whatever')$$, pg_temp.rid(current_setting('test.ref_anon'))), '22023', 'closing rejects an unknown outcome');
SELECT pg_temp.ok((SELECT assigned_handler_id = pg_temp.uid(10) FROM public.ethics_list_reports() WHERE case_ref = current_setting('test.ref_anon')), 'starting review assigns the acting handler');
SELECT pg_temp.fails_with(format($$SELECT public.ethics_message_reporter(%L, 'too short')$$, pg_temp.rid(current_setting('test.ref_anon'))), '22023', 'reporter message length is enforced');
SELECT public.ethics_message_reporter(pg_temp.rid(current_setting('test.ref_anon')), 'We have started looking into this. Thank you for raising it.');
SELECT pg_temp.ok(public.ethics_transition_report(pg_temp.rid(current_setting('test.ref_anon')), 'closed', 'Findings recorded in the case file.', 'partially_substantiated') = 'closed', 'close with an outcome');
SELECT pg_temp.fails_with(format($$SELECT public.ethics_transition_report(%L, 'in_review', 'reopening a closed case')$$, pg_temp.rid(current_setting('test.ref_anon'))), '55000', 'a closed case cannot be reopened');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT pg_temp.ok((SELECT status = 'closed' AND outcome = 'partially_substantiated' AND feedback LIKE 'We have started%' AND acknowledged_at IS NOT NULL AND closed_at IS NOT NULL
                     FROM public.ethics_reporter_status(current_setting('test.ref_anon'), pg_temp.h('a'))), 'reporter sees status, outcome label and feedback with the access code');
RESET ROLE;
SELECT pg_temp.ok((SELECT array_agg(event ORDER BY id) FROM public.ethics_report_events WHERE report_id = pg_temp.rid(current_setting('test.ref_anon')) AND event <> 'viewed')
                  = ARRAY['submitted','acknowledged','review_started','message_to_reporter','closed'], 'event trail records every step in order');

-- 8. immutability and append-only ---------------------------------------------------------------------------------------------------
SELECT pg_temp.fails_with(format($$UPDATE public.ethics_reports SET description = 'rewritten twenty chars!' WHERE id = %L$$, pg_temp.rid(current_setting('test.ref_named'))), '42501', 'report content cannot be rewritten');
SELECT pg_temp.fails_with(format($$UPDATE public.ethics_reports SET reporter_contact = 'x@example.test' WHERE id = %L$$, pg_temp.rid(current_setting('test.ref_named'))), '42501', 'reporter contact cannot be rewritten');
SELECT pg_temp.fails_with(format($$UPDATE public.ethics_reports SET status = 'received', outcome = NULL, closed_at = NULL WHERE id = %L$$, pg_temp.rid(current_setting('test.ref_anon'))), '42501', 'a closed case cannot be reopened by a direct UPDATE');
SELECT pg_temp.fails_with(format($$DELETE FROM public.ethics_reports WHERE id = %L$$, pg_temp.rid(current_setting('test.ref_anon'))), '42501', 'rows cannot be deleted directly');
SELECT pg_temp.fails_with($$UPDATE public.ethics_report_events SET note = 'edited'$$, '42501', 'events cannot be updated');
SELECT pg_temp.fails_with($$DELETE FROM public.ethics_report_events$$, '42501', 'events cannot be deleted');

-- 9. recusal ---------------------------------------------------------------------------------------------------------------------------
SELECT pg_temp.as_user(pg_temp.uid(11));
SELECT pg_temp.fails_with(format($$SELECT public.ethics_recuse_self(%L, 'short')$$, pg_temp.rid(current_setting('test.ref_third'))), '22023', 'recusal requires a note');
SELECT pg_temp.ok(public.ethics_recuse_self(pg_temp.rid(current_setting('test.ref_third')), 'I am named in this report.') = 1, 'recusal reports how many other handlers remain');
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_list_reports() WHERE case_ref = current_setting('test.ref_third')) = 0, 'a recused handler no longer lists the case');
SELECT pg_temp.fails_with(format($$SELECT public.ethics_get_report(%L)$$, pg_temp.rid(current_setting('test.ref_third'))), 'P0002', 'a recused handler cannot read the case');
SELECT pg_temp.fails_with(format($$SELECT public.ethics_transition_report(%L, 'acknowledged', 'acting on a recused case')$$, pg_temp.rid(current_setting('test.ref_third'))), 'P0002', 'a recused handler cannot act on the case');
RESET ROLE;
SELECT pg_temp.as_user(pg_temp.uid(10));
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_list_reports() WHERE case_ref = current_setting('test.ref_third')) = 1, 'the other handler still sees the case');
SELECT pg_temp.ok(public.ethics_recuse_self(pg_temp.rid(current_setting('test.ref_third')), 'Conflict of interest, escalating.') = 0, 'last recusal returns 0: external route needed');
RESET ROLE;
SELECT pg_temp.ok((SELECT recused_handler_ids @> ARRAY[pg_temp.uid(10), pg_temp.uid(11)] FROM public.ethics_reports WHERE case_ref = current_setting('test.ref_third')), 'both recusals are stored');

-- 10. purge ------------------------------------------------------------------------------------------------------------------------------
SET LOCAL ROLE service_role;
SELECT pg_temp.fails_with(format($$SELECT public.ethics_purge_report(%L)$$, pg_temp.rid(current_setting('test.ref_named'))), '55000', 'an open case cannot be purged');
SELECT pg_temp.ok(public.ethics_purge_report(pg_temp.rid(current_setting('test.ref_anon'))), 'a closed case can be purged by service_role');
SELECT pg_temp.ok(NOT public.ethics_purge_report(gen_random_uuid()), 'purging an unknown id is a no-op');
RESET ROLE;
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_reports WHERE case_ref = current_setting('test.ref_anon')) = 0, 'purged report is gone');
SELECT pg_temp.ok((SELECT count(*) FROM public.ethics_report_events e WHERE NOT EXISTS (SELECT 1 FROM public.ethics_reports r WHERE r.id = e.report_id)) = 0, 'purged report left no orphan events');
SELECT pg_temp.ok((SELECT count(*) = 1 FROM public.ethics_purge_log WHERE case_ref = current_setting('test.ref_anon')), 'a tombstone with only the case reference remains');
SELECT pg_temp.ok(current_setting('vireek.ethics_purge', true) IS DISTINCT FROM 'on', 'purge flag is switched off again');
SELECT pg_temp.fails_with(format($$DELETE FROM public.ethics_reports WHERE id = %L$$, pg_temp.rid(current_setting('test.ref_named'))), '42501', 'direct deletes stay blocked after a purge');

ROLLBACK;
