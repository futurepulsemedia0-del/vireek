-- Run (needs the Vireek schema applied, incl. 20271021000000_call_dispositions.sql and
-- 20290404000000_call_dispositions_hardening.sql):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/database/call_dispositions.test.sql
-- One transaction, rolled back. Prints "PASS: ..." per check.
BEGIN;

CREATE FUNCTION pg_temp.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END; $$;

-- Runs stmt and requires it to fail with the given message text (our RPC errors are message codes).
CREATE FUNCTION pg_temp.fails_msg(stmt text, msg text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE stmt; EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = msg THEN RAISE NOTICE 'PASS: %', label; RETURN; END IF;
    RAISE EXCEPTION 'FAIL: % (got % / %)', label, SQLSTATE, SQLERRM;
  END;
  RAISE EXCEPTION 'FAIL: % (no error raised)', label;
END; $$;

CREATE FUNCTION pg_temp.as_user(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', uid)::text, true);
  SET LOCAL ROLE authenticated;
END; $$;

-- fixtures (superuser) -------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000001','owner@a.test'),
 ('aaaaaaaa-0000-0000-0000-000000000002','tech@a.test'),
 ('aaaaaaaa-0000-0000-0000-000000000003','pending@a.test'),
 ('bbbbbbbb-0000-0000-0000-000000000001','owner@b.test');
INSERT INTO public.profiles (id, email) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000001','owner@a.test'),
 ('bbbbbbbb-0000-0000-0000-000000000001','owner@b.test');
INSERT INTO public.team_members (account_owner_id, member_email, user_id, invite_status) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000001','tech@a.test','aaaaaaaa-0000-0000-0000-000000000002','active'),
 ('aaaaaaaa-0000-0000-0000-000000000001','pending@a.test','aaaaaaaa-0000-0000-0000-000000000003','pending');
INSERT INTO public.calls (id, user_id) VALUES
 ('c0000000-0000-0000-0000-00000000000a','aaaaaaaa-0000-0000-0000-000000000001'),
 ('c0000000-0000-0000-0000-00000000000b','aaaaaaaa-0000-0000-0000-000000000001'),
 ('c0000000-0000-0000-0000-00000000000c','aaaaaaaa-0000-0000-0000-000000000001'),
 ('c0000000-0000-0000-0000-00000000000d','bbbbbbbb-0000-0000-0000-000000000001'),
 ('c0000000-0000-0000-0000-00000000000e','aaaaaaaa-0000-0000-0000-000000000001');

-- 1. staff cannot forge AI provenance (criterion 1) ---------------------------------
SELECT pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000002');
SELECT pg_temp.fails_msg($$INSERT INTO public.call_dispositions (call_id, outcome, source, ai_outcome, ai_confidence)
  VALUES ('c0000000-0000-0000-0000-00000000000a','quoted','ai','booked',0.99)$$, 'follow_up_required',
  'forged source=ai insert on a follow-up outcome is rejected (forced to staff)');
INSERT INTO public.call_dispositions (call_id, outcome, source, ai_outcome, ai_confidence)
  VALUES ('c0000000-0000-0000-0000-00000000000a','booked','ai','spam',0.99);
SELECT pg_temp.ok((SELECT source = 'staff' AND ai_outcome IS NULL AND ai_confidence IS NULL AND set_by = 'aaaaaaaa-0000-0000-0000-000000000002'
  FROM public.call_dispositions WHERE call_id = 'c0000000-0000-0000-0000-00000000000a'),
  'client insert is stored as staff, ai fields NULL, set_by = caller');

-- 2. client cannot rewrite AI fields or flip source on update -------------------------
RESET ROLE;
INSERT INTO public.call_dispositions (call_id, user_id, outcome, source, ai_outcome, ai_confidence)
  VALUES ('c0000000-0000-0000-0000-00000000000e','aaaaaaaa-0000-0000-0000-000000000001','spam','ai','spam',0.95);
SELECT pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000002');
UPDATE public.call_dispositions SET ai_outcome = 'booked', ai_confidence = 0.10, source = 'ai', set_by = 'aaaaaaaa-0000-0000-0000-000000000001'
  WHERE call_id = 'c0000000-0000-0000-0000-00000000000e';
SELECT pg_temp.ok((SELECT ai_outcome = 'spam' AND ai_confidence = 0.95 AND source = 'staff' AND set_by = 'aaaaaaaa-0000-0000-0000-000000000002'
  FROM public.call_dispositions WHERE call_id = 'c0000000-0000-0000-0000-00000000000e'),
  'client update cannot change ai_outcome / ai_confidence, source becomes staff, set_by = caller');

-- 3. follow-up rule cannot be bypassed by nulling the link (criterion 2) ---------------
SELECT public.set_call_disposition('c0000000-0000-0000-0000-00000000000b','quoted',NULL,'{"title":"Send quote"}');
SELECT pg_temp.fails_msg($$UPDATE public.call_dispositions SET follow_up_task_id = NULL WHERE call_id = 'c0000000-0000-0000-0000-00000000000b'$$,
  'follow_up_required', 'direct UPDATE of follow_up_task_id to NULL on a staff quoted row is rejected');
SELECT pg_temp.fails_msg($$UPDATE public.call_dispositions SET outcome = 'quoted' WHERE call_id = 'c0000000-0000-0000-0000-00000000000e'$$,
  'follow_up_required', 'changing a row to a follow-up outcome by direct UPDATE without a task is rejected');

-- 4. deleting the linked task is never blocked (RI SET NULL) -----------------------------
SELECT pg_temp.ok((SELECT count(*) = 1 FROM public.tasks WHERE title = 'Send quote'), 'precondition: one Send quote task');
DELETE FROM public.tasks WHERE title = 'Send quote';
SELECT pg_temp.ok((SELECT follow_up_task_id IS NULL AND outcome = 'quoted' FROM public.call_dispositions WHERE call_id = 'c0000000-0000-0000-0000-00000000000b'),
  'deleting the linked task succeeds and only nulls the link');

-- 5. one task per call; outcome change edits the open task (criterion 4) -------------------
SELECT public.set_call_disposition('c0000000-0000-0000-0000-00000000000c','quoted',NULL,'{"title":"Send quote C"}');
SELECT pg_temp.ok((public.set_call_disposition('c0000000-0000-0000-0000-00000000000c','quoted',NULL,'{"title":"Send quote C"}') ->> 'task_created')::boolean = false,
  'double submit with the same title creates no second task');
SELECT pg_temp.ok((public.set_call_disposition('c0000000-0000-0000-0000-00000000000c','no_answer',NULL,'{"title":"Call back C","priority":"high"}') ->> 'task_updated')::boolean,
  'changing outcome with a new title edits the linked open task');
SELECT pg_temp.ok((SELECT count(*) = 1 FROM public.tasks WHERE title IN ('Send quote C','Call back C')), 'no orphan task: exactly one task for the call');
SELECT pg_temp.ok((SELECT t.title = 'Call back C' AND t.priority = 'high' FROM public.tasks t
  JOIN public.call_dispositions d ON d.follow_up_task_id = t.id WHERE d.call_id = 'c0000000-0000-0000-0000-00000000000c'), 'linked task carries the new title/priority');

-- 6. validation (criterion 5) ----------------------------------------------------------------
SELECT pg_temp.fails_msg($$SELECT public.set_call_disposition('c0000000-0000-0000-0000-00000000000a','quoted',NULL,'{"title":"x","due_at":"not-a-date"}')$$,
  'invalid_follow_up', 'bad due_at -> invalid_follow_up');
SELECT pg_temp.fails_msg($$SELECT public.set_call_disposition('c0000000-0000-0000-0000-00000000000a','quoted',NULL,'{"title":"x","assigned_to":"nope"}')$$,
  'invalid_follow_up', 'bad assigned_to uuid -> invalid_follow_up');
SELECT pg_temp.fails_msg($$SELECT public.set_call_disposition('c0000000-0000-0000-0000-00000000000a','quoted',NULL,'{"title":"x","priority":"critical"}')$$,
  'invalid_follow_up', 'unknown priority -> invalid_follow_up');
SELECT pg_temp.fails_msg($$SELECT public.set_call_disposition('c0000000-0000-0000-0000-00000000000a','quoted',NULL,'{"title":"x","assigned_to":"bbbbbbbb-0000-0000-0000-000000000001"}')$$,
  'invalid_follow_up', 'assignee from another account is rejected');
SELECT pg_temp.fails_msg($$SELECT public.set_call_disposition('c0000000-0000-0000-0000-00000000000a','quoted',NULL,'{"title":"x","assigned_to":"aaaaaaaa-0000-0000-0000-000000000003"}')$$,
  'invalid_follow_up', 'pending (not active) team member cannot be assigned');
SELECT pg_temp.fails_msg($$SELECT public.set_call_disposition('c0000000-0000-0000-0000-00000000000a','quoted',NULL,'[1]')$$,
  'invalid_follow_up', 'non-object p_task is rejected');
SELECT pg_temp.ok((public.set_call_disposition('c0000000-0000-0000-0000-00000000000a','quoted',NULL,
  '{"title":"Assign ok","assigned_to":"aaaaaaaa-0000-0000-0000-000000000002","assigned_to_name":"Tech"}') ->> 'task_created')::boolean, 'active teammate can be assigned');
SELECT pg_temp.fails_msg($$SELECT public.set_call_disposition('c0000000-0000-0000-0000-00000000000d','booked')$$,
  'call_not_found', 'a call of another account is not found (tenant isolation)');
SELECT pg_temp.fails_msg($$SELECT public.set_call_disposition('c0000000-0000-0000-0000-00000000000e','quoted')$$,
  'follow_up_required', 'quoted without p_task and without a linked task is rejected');

-- 7. audit trail (criterion 6) ------------------------------------------------------------------
RESET ROLE;
SELECT pg_temp.ok((SELECT count(*) >= 5 FROM public.audit_log WHERE action = 'call_disposition.set' AND user_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  'set writes audit rows under the account owner id');
SELECT pg_temp.ok((SELECT NOT bool_or(coalesce(row_to_json(a)::text, '') ILIKE '%Send quote%') FROM public.audit_log a WHERE action = 'call_disposition.set'),
  'audit rows contain no task title / note text');
SELECT pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
DELETE FROM public.call_dispositions WHERE call_id = 'c0000000-0000-0000-0000-00000000000e';
RESET ROLE;
SELECT pg_temp.ok((SELECT count(*) = 1 FROM public.audit_log WHERE action = 'call_disposition.deleted'), 'direct delete is audited');

-- 8. atomic AI tagging (criterion 7) ------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.fails_msg($$SELECT public.auto_tag_call_disposition('c0000000-0000-0000-0000-00000000000e','aaaaaaaa-0000-0000-0000-000000000001','spam',0.9)$$,
  'permission denied for function auto_tag_call_disposition', 'authenticated cannot execute auto_tag_call_disposition');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT pg_temp.ok((public.auto_tag_call_disposition('c0000000-0000-0000-0000-00000000000e','aaaaaaaa-0000-0000-0000-000000000001','spam',0.95) ->> 'tagged')::boolean, 'service_role tags spam');
SELECT pg_temp.ok((public.auto_tag_call_disposition('c0000000-0000-0000-0000-00000000000e','aaaaaaaa-0000-0000-0000-000000000001','spam',0.95) ->> 'reason') = 'already_tagged', 'second AI tag is a no-op (human/previous decision wins)');
SELECT pg_temp.ok((public.auto_tag_call_disposition('c0000000-0000-0000-0000-00000000000d','aaaaaaaa-0000-0000-0000-000000000001','spam',0.95) ->> 'reason') = 'call_not_found', 'call of another user_id is not tagged');
SELECT pg_temp.fails_msg($$SELECT public.auto_tag_call_disposition('c0000000-0000-0000-0000-00000000000d','bbbbbbbb-0000-0000-0000-000000000001','no_answer',0.75)$$,
  'invalid_follow_up', 'no_answer without a task payload is rejected and writes nothing');
SELECT pg_temp.ok((SELECT count(*) = 0 FROM public.call_dispositions WHERE call_id = 'c0000000-0000-0000-0000-00000000000d'), 'rejected AI tag left no row');
SELECT pg_temp.ok((public.auto_tag_call_disposition('c0000000-0000-0000-0000-00000000000d','bbbbbbbb-0000-0000-0000-000000000001','no_answer',0.75,
  '{"title":"Call back caller","due_at":"2030-01-01T10:00:00Z"}') ->> 'task_created')::boolean, 'no_answer creates row and task together');
SELECT pg_temp.ok((SELECT d.source = 'ai' AND d.follow_up_task_id IS NOT NULL FROM public.call_dispositions d WHERE d.call_id = 'c0000000-0000-0000-0000-00000000000d'), 'AI row is linked to its task');
SELECT pg_temp.fails_msg($$SELECT public.auto_tag_call_disposition('c0000000-0000-0000-0000-00000000000d','bbbbbbbb-0000-0000-0000-000000000001','quoted',0.9)$$,
  'invalid_outcome', 'AI cannot tag outcomes outside spam / booked / no_answer');
RESET ROLE;

ROLLBACK;
