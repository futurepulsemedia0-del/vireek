-- Run (needs the Vireek schema applied, incl. 20290404000000_call_summary_email.sql):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/database/call_summary_email.test.sql
-- One transaction, rolled back. Prints "PASS: ..." per check; any failure raises and aborts.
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
  EXECUTE 'SET LOCAL ROLE authenticated';
END; $$;

CREATE FUNCTION pg_temp.n_rows(call uuid) RETURNS integer LANGUAGE sql AS
$$ SELECT count(*)::int FROM public.call_summary_emails WHERE call_id = call $$;

-- fixtures ---------------------------------------------------------------------------------------
INSERT INTO auth.users (id, email) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000001','ownerA@a.test'),
 ('bbbbbbbb-0000-0000-0000-000000000001','ownerB@b.test'),
 ('aaaaaaaa-0000-0000-0000-0000000000a2','memberA@a.test');
INSERT INTO public.profiles (id, email) VALUES
 ('aaaaaaaa-0000-0000-0000-000000000001','ownerA@a.test'),
 ('bbbbbbbb-0000-0000-0000-000000000001','ownerB@b.test');
INSERT INTO public.team_members (id, account_owner_id, member_email, invite_status) VALUES
 ('aaaaaaaa-0000-0000-0000-0000000000a2','aaaaaaaa-0000-0000-0000-000000000001','memberA@a.test','active');

-- 1. flag OFF (default): no outbox rows ------------------------------------------------------------
INSERT INTO public.calls (id, user_id, duration_seconds, summary) VALUES ('c0000000-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001', 60, 's');
SELECT pg_temp.ok(pg_temp.n_rows('c0000000-0000-0000-0000-000000000001') = 0, 'flag off: no outbox row');

-- 2. flag ON ---------------------------------------------------------------------------------------
UPDATE public.feature_flags SET enabled = true WHERE key = 'call_summary_email';
INSERT INTO public.calls (id, user_id, duration_seconds) VALUES ('c0000000-0000-0000-0000-000000000002','aaaaaaaa-0000-0000-0000-000000000001', NULL);
SELECT pg_temp.ok(pg_temp.n_rows('c0000000-0000-0000-0000-000000000002') = 0, 'in-progress call (duration NULL): no row');
UPDATE public.calls SET duration_seconds = 42 WHERE id = 'c0000000-0000-0000-0000-000000000002';
SELECT pg_temp.ok(pg_temp.n_rows('c0000000-0000-0000-0000-000000000002') = 1, 'duration first set: exactly one row');
UPDATE public.calls SET duration_seconds = 43 WHERE id = 'c0000000-0000-0000-0000-000000000002';
UPDATE public.calls SET duration_seconds = NULL WHERE id = 'c0000000-0000-0000-0000-000000000002';
UPDATE public.calls SET duration_seconds = 44 WHERE id = 'c0000000-0000-0000-0000-000000000002';
SELECT pg_temp.ok(pg_temp.n_rows('c0000000-0000-0000-0000-000000000002') = 1, 'repeated updates never create a second row');
INSERT INTO public.calls (id, user_id, duration_seconds) VALUES ('c0000000-0000-0000-0000-000000000003','aaaaaaaa-0000-0000-0000-000000000001', 5);
SELECT pg_temp.ok(pg_temp.n_rows('c0000000-0000-0000-0000-000000000003') = 1, 'insert with duration: one row');
SELECT pg_temp.ok((SELECT status = 'pending' AND next_attempt_at > now() + interval '90 seconds' FROM public.call_summary_emails WHERE call_id = 'c0000000-0000-0000-0000-000000000003'), 'new row is pending with ~2 min settle delay');
SELECT pg_temp.fails_with($$INSERT INTO public.call_summary_emails (user_id, call_id) VALUES ('aaaaaaaa-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000003')$$, '23505', 'UNIQUE(call_id) enforced');

-- 3. prefs: enabled=false suppresses --------------------------------------------------------------
INSERT INTO public.call_summary_email_prefs (user_id, enabled) VALUES ('bbbbbbbb-0000-0000-0000-000000000001', false);
INSERT INTO public.calls (id, user_id, duration_seconds) VALUES ('c0000000-0000-0000-0000-000000000004','bbbbbbbb-0000-0000-0000-000000000001', 30);
SELECT pg_temp.ok(pg_temp.n_rows('c0000000-0000-0000-0000-000000000004') = 0, 'prefs.enabled=false: no row');
SELECT pg_temp.fails_with($$INSERT INTO public.call_summary_email_prefs (user_id, min_duration_seconds) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 99999)$$, '23514', 'min_duration_seconds range enforced');

-- 4. trigger never breaks the call write ----------------------------------------------------------
ALTER TABLE public.call_summary_emails RENAME TO call_summary_emails_x;
INSERT INTO public.calls (id, user_id, duration_seconds) VALUES ('c0000000-0000-0000-0000-000000000005','aaaaaaaa-0000-0000-0000-000000000001', 12);
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM public.calls WHERE id = 'c0000000-0000-0000-0000-000000000005'), 'outbox failure does not abort the calls write');
ALTER TABLE public.call_summary_emails_x RENAME TO call_summary_emails;

-- 5. claim RPC ------------------------------------------------------------------------------------
UPDATE public.call_summary_emails SET next_attempt_at = now() + interval '1 hour';
SELECT pg_temp.ok((SELECT count(*) FROM public.claim_call_summary_emails(10)) = 0, 'claim: future rows are not claimed');
UPDATE public.call_summary_emails SET next_attempt_at = now() - interval '1 minute';
SELECT pg_temp.ok((SELECT count(*) FROM public.claim_call_summary_emails(10)) = 2, 'claim: due rows claimed');
SELECT pg_temp.ok((SELECT count(*) FROM public.claim_call_summary_emails(10)) = 0, 'claim: a leased row is not claimed twice');
SELECT pg_temp.ok((SELECT bool_and(status = 'sending' AND attempts = 1 AND lease_until > now()) FROM public.call_summary_emails), 'claim: status sending, attempts=1, lease set');
UPDATE public.call_summary_emails SET lease_until = now() - interval '1 second';
SELECT pg_temp.ok((SELECT count(*) FROM public.claim_call_summary_emails(10)) = 2, 'claim: expired lease is re-claimed');
SELECT pg_temp.ok((SELECT bool_and(attempts = 2) FROM public.call_summary_emails), 'claim: attempts incremented on re-claim');
UPDATE public.call_summary_emails SET attempts = 5, lease_until = now() - interval '1 second';
SELECT pg_temp.ok((SELECT count(*) FROM public.claim_call_summary_emails(10)) = 0, 'claim: exhausted rows are not claimed');
SELECT pg_temp.ok((SELECT bool_and(status = 'dead') FROM public.call_summary_emails), 'claim: exhausted rows become dead');
SELECT pg_temp.ok((SELECT count(*) FROM public.claim_call_summary_emails(0)) = 0, 'claim: limit 0 is clamped, no error');

-- 6. RLS / grants ---------------------------------------------------------------------------------
INSERT INTO public.call_summary_emails (user_id, call_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000004');
SELECT pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
SELECT pg_temp.ok((SELECT count(*) FROM public.call_summary_emails WHERE user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 2, 'owner A reads own outbox rows');
SELECT pg_temp.ok((SELECT count(*) FROM public.call_summary_emails WHERE user_id = 'bbbbbbbb-0000-0000-0000-000000000001') = 0, 'owner A cannot read tenant B rows');
SELECT pg_temp.fails_with($$INSERT INTO public.call_summary_emails (user_id, call_id) VALUES ('aaaaaaaa-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000005')$$, '42501', 'authenticated cannot write the outbox');
SELECT pg_temp.fails_with($$SELECT * FROM public.claim_call_summary_emails(1)$$, '42501', 'authenticated cannot call the claim RPC');
SELECT pg_temp.ok((SELECT count(*) FROM public.call_summary_email_prefs) = 0, 'owner A cannot read tenant B prefs');
INSERT INTO public.call_summary_email_prefs (user_id, include_team) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', true);
SELECT pg_temp.ok((SELECT include_team FROM public.call_summary_email_prefs), 'owner A writes own prefs');
SELECT pg_temp.fails_with($$INSERT INTO public.call_summary_email_prefs (user_id) VALUES ('bbbbbbbb-0000-0000-0000-000000000001')$$, '42501', 'owner A cannot write prefs for tenant B');
RESET ROLE;

SELECT pg_temp.as_user('aaaaaaaa-0000-0000-0000-0000000000a2');
SELECT pg_temp.ok((SELECT count(*) FROM public.call_summary_emails) = 2, 'team member reads the owner account outbox rows (status only)');
SELECT pg_temp.ok((SELECT count(*) FROM public.call_summary_email_prefs) = 0, 'team member cannot read owner prefs');
WITH u AS (UPDATE public.call_summary_email_prefs SET enabled = false RETURNING 1)
SELECT pg_temp.ok((SELECT count(*) FROM u) = 0, 'team member cannot update owner prefs');
SELECT pg_temp.fails_with($$INSERT INTO public.call_summary_email_prefs (user_id) VALUES ('aaaaaaaa-0000-0000-0000-0000000000a2')$$, '42501', 'team member cannot create prefs');
RESET ROLE;
ROLLBACK;
-- 7. retention (needs 20290404000100_call_summary_email_hardening.sql) -----------------------------------
UPDATE public.call_summary_emails SET status = 'sent', sent_at = now() - interval '100 days', created_at = now() - interval '100 days';
INSERT INTO public.calls (id, user_id, duration_seconds) VALUES ('c0000000-0000-0000-0000-000000000006','aaaaaaaa-0000-0000-0000-000000000001', 20);
SELECT pg_temp.ok((SELECT public.purge_call_summary_emails(90)) = 3, 'purge removes finished rows older than 90 days');
SELECT pg_temp.ok((SELECT count(*) FROM public.call_summary_emails) = 1, 'purge keeps the recent row');
SELECT pg_temp.ok((SELECT public.purge_call_summary_emails(1)) = 0, 'purge clamps days to a 7-day minimum (a 1-day request deletes nothing recent)');
SELECT pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
SELECT pg_temp.fails_with($$SELECT public.purge_call_summary_emails(90)$$, '42501', 'authenticated cannot call purge');
RESET ROLE;
