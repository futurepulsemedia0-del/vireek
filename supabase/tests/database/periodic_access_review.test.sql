-- Periodic access review (ACC-03). Needs the Vireek schema applied incl. 20281103000000_sensitive_read_access_log.sql and
-- 20290403000000_periodic_access_review.sql. Run:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/database/periodic_access_review.test.sql
-- One transaction, rolled back at the end. Prints "PASS: ..." per check; the first failure aborts.
BEGIN;

CREATE FUNCTION pg_temp.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END; $$;

-- statement must fail with SQLSTATE `code` and (optionally) a message containing `frag`
CREATE FUNCTION pg_temp.fails_with(stmt text, code text, frag text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE stmt; EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE = code AND (frag IS NULL OR SQLERRM LIKE '%' || frag || '%') THEN RAISE NOTICE 'PASS: %', label; RETURN; END IF;
    RAISE EXCEPTION 'FAIL: % (got % / %)', label, SQLSTATE, SQLERRM;
  END;
  RAISE EXCEPTION 'FAIL: % (no error raised)', label;
END; $$;

CREATE FUNCTION pg_temp.as_user(uid uuid, claims jsonb DEFAULT '{}') RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claims', (jsonb_build_object('sub', uid) || claims)::text, true);
  SET LOCAL ROLE authenticated;
END; $$;
CREATE FUNCTION pg_temp.as_super() RETURNS void LANGUAGE plpgsql AS $$
BEGIN RESET ROLE; PERFORM set_config('request.jwt.claims', '', true); END; $$;

CREATE FUNCTION pg_temp.uid(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('eeeeeeee-0000-0000-0000-' || lpad(to_hex(n), 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.stepup() RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object('aal', 'aal1', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch FROM now())::bigint)));
$$;
CREATE FUNCTION pg_temp.yr() RETURNS int LANGUAGE sql AS $$ SELECT extract(year FROM now() AT TIME ZONE 'UTC')::int $$;
CREATE FUNCTION pg_temp.qt() RETURNS int LANGUAGE sql AS $$ SELECT extract(quarter FROM now() AT TIME ZONE 'UTC')::int $$;

-- fixtures: staff 1..5 (A,B,C,D,E), non-staff 9 (customer owner with an admin team member)
INSERT INTO auth.users (id, email) SELECT pg_temp.uid(n), 'u' || n || '@vireek.test' FROM generate_series(1, 5) n UNION ALL SELECT pg_temp.uid(9), 'cust@acme.test';
INSERT INTO profiles (id, email, is_staff) SELECT pg_temp.uid(n), 'u' || n || '@vireek.test', true FROM generate_series(1, 5) n ON CONFLICT (id) DO UPDATE SET is_staff = true;
INSERT INTO profiles (id, email, is_staff) VALUES (pg_temp.uid(9), 'cust@acme.test', false) ON CONFLICT (id) DO UPDATE SET is_staff = false;
INSERT INTO team_members (account_owner_id, member_email, role, invite_status) VALUES (pg_temp.uid(9), 'admin@acme.test', 'admin', 'active');
INSERT INTO trusted_devices (id, user_id, device_token_hash, device_name, expires_at) VALUES ('cccccccc-0000-0000-0000-000000000001', pg_temp.uid(3), 'h1', 'Laptop', now() + interval '10 days');
INSERT INTO api_keys (id, user_id, name, key_prefix, key_hash, scopes) VALUES ('dddddddd-0000-0000-0000-000000000001', pg_temp.uid(3), 'ci', 'vrk_live_zzzz', 'hash-1', ARRAY['calls:read']);

-- 0. structure ---------------------------------------------------------------------
SELECT pg_temp.ok((SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.access_review_policy'::regclass, 'public.access_review_decisions'::regclass, 'public.access_review_records'::regclass)), 'RLS enabled on all three tables');
SELECT pg_temp.ok(NOT has_table_privilege('authenticated', 'public.access_review_decisions', 'insert') AND NOT has_table_privilege('authenticated', 'public.access_review_decisions', 'update') AND NOT has_table_privilege('authenticated', 'public.access_review_decisions', 'delete'), 'no client write grant on decisions');
SELECT pg_temp.ok(NOT has_table_privilege('authenticated', 'public.access_review_records', 'insert') AND NOT has_table_privilege('authenticated', 'public.access_review_policy', 'select'), 'no client write on records, no client read on policy');
SELECT pg_temp.ok(NOT has_function_privilege('authenticated', 'public.access_review_scope()', 'execute') AND NOT has_function_privilege('anon', 'public.staff_access_review_decide(integer,integer,text,text,text,text)', 'execute'), 'internal scope not callable by clients; anon cannot decide');

-- 1. access control ------------------------------------------------------------------
SELECT pg_temp.as_user(pg_temp.uid(9), pg_temp.stepup());
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_items(%s,%s)', pg_temp.yr(), pg_temp.qt()), '42501', 'forbidden', 'non-staff cannot list');
SELECT pg_temp.fails_with('SELECT public.staff_access_review_overview()', '42501', 'forbidden', 'non-staff cannot read the overview');
SELECT pg_temp.ok((SELECT count(*) FROM public.access_review_decisions) = 0, 'RLS: non-staff sees zero decision rows');
SELECT pg_temp.as_user(pg_temp.uid(1));   -- staff, NO step-up
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_items(%s,%s)', pg_temp.yr(), pg_temp.qt()), 'SR401', NULL, 'staff without step-up is refused');
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_decide(%s,%s,''staff'',%L,''confirmed'')', pg_temp.yr(), pg_temp.qt(), pg_temp.uid(2)), 'SR401', NULL, 'decide needs step-up');

-- 2. scope content (A, with step-up) ---------------------------------------------------
SELECT pg_temp.as_user(pg_temp.uid(1), pg_temp.stepup());
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_items(%s,%s)', pg_temp.yr() - 1, pg_temp.qt()), '22023', NULL, 'periods older than the previous quarter are refused');
SELECT pg_temp.ok((public.staff_access_review_items(pg_temp.yr(), pg_temp.qt()) -> 'counts' -> 'staff' ->> 'total')::int >= 4, 'staff users are listed');
SELECT pg_temp.ok((public.staff_access_review_items(pg_temp.yr(), pg_temp.qt(), 'staff_device') ->> 'total')::int >= 1, 'staff device is listed');
SELECT pg_temp.ok((public.staff_access_review_items(pg_temp.yr(), pg_temp.qt(), 'staff_api_key') ->> 'total')::int >= 1, 'staff API key is listed');
SELECT pg_temp.ok((public.staff_access_review_items(pg_temp.yr(), pg_temp.qt(), 'team_admin') ->> 'total')::int >= 1, 'customer admin is listed');
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.staff_access_review_items(pg_temp.yr(), pg_temp.qt(), 'staff') -> 'items') i WHERE i ->> 'subject_id' = pg_temp.uid(9)::text), 'customer owners are not listed');
SELECT pg_temp.ok((SELECT (i ->> 'is_self')::boolean FROM jsonb_array_elements(public.staff_access_review_items(pg_temp.yr(), pg_temp.qt(), 'staff') -> 'items') i WHERE i ->> 'subject_id' = pg_temp.uid(1)::text), 'own row is flagged is_self');
SELECT pg_temp.ok((public.staff_access_review_items(pg_temp.yr(), pg_temp.qt(), NULL, 1000, -5) ->> 'limit')::int = 100 AND (public.staff_access_review_items(pg_temp.yr(), pg_temp.qt(), NULL, 1000, -5) ->> 'offset')::int = 0, 'limit capped at 100, negative offset clamped');
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_items(%s,%s,''owners'')', pg_temp.yr(), pg_temp.qt()), '22023', NULL, 'unknown kind refused');

-- 3. deciding --------------------------------------------------------------------------
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_decide(%s,%s,''staff'',%L,''confirmed'')', pg_temp.yr(), pg_temp.qt(), pg_temp.uid(1)), '42501', 'cannot_review_own_access', 'cannot decide own staff row');
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_decide(%s,%s,''staff'',%L,''revoked'',''short'')', pg_temp.yr(), pg_temp.qt(), pg_temp.uid(4)), '22023', 'revocation_note_required', 'revoke needs a real reason');
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_decide(%s,%s,''staff'',%L,''confirmed'')', pg_temp.yr(), pg_temp.qt(), pg_temp.uid(9)), '02000', 'not_found', 'a non-privileged id is not in scope');
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_decide(%s,%s,''team_admin'',%L,''revoked'',''customer admin, not ours'')', pg_temp.yr(), pg_temp.qt(), (SELECT id FROM team_members WHERE member_email = 'admin@acme.test')), '42501', 'not_revocable', 'customer admins are confirm-only');
SELECT pg_temp.ok((public.staff_access_review_decide(pg_temp.yr(), pg_temp.qt(), 'staff', pg_temp.uid(2)::text, 'confirmed') ->> 'ok')::boolean, 'confirm staff B');
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_decide(%s,%s,''staff'',%L,''confirmed'')', pg_temp.yr(), pg_temp.qt(), pg_temp.uid(2)), '23505', 'already_decided', 'a second decision on the same item is refused');
SELECT pg_temp.fails_with(format('UPDATE profiles SET is_staff = false WHERE id = %L', pg_temp.uid(1)), '42501', 'is_staff cannot be changed', 'direct client is_staff change (own row) is still refused');
SELECT pg_temp.ok((public.staff_access_review_decide(pg_temp.yr(), pg_temp.qt(), 'staff', pg_temp.uid(4)::text, 'revoked', 'left the company in the quarter') ->> 'ok')::boolean, 'revoke staff D');
SELECT pg_temp.as_super();
SELECT pg_temp.ok((SELECT NOT is_staff FROM profiles WHERE id = pg_temp.uid(4)), 'D is no longer staff');
SELECT pg_temp.ok(coalesce(current_setting('vireek.access_review_revoke', true), '') <> 'on', 'revoke flag does not leak past the function');
SELECT pg_temp.as_user(pg_temp.uid(1), pg_temp.stepup());
SELECT pg_temp.ok((public.staff_access_review_decide(pg_temp.yr(), pg_temp.qt(), 'staff_device', 'cccccccc-0000-0000-0000-000000000001', 'revoked', 'device lost, replaced') ->> 'ok')::boolean, 'revoke staff device');
SELECT pg_temp.ok((public.staff_access_review_decide(pg_temp.yr(), pg_temp.qt(), 'staff_api_key', 'dddddddd-0000-0000-0000-000000000001', 'revoked', 'key no longer needed') ->> 'ok')::boolean, 'revoke staff API key');
SELECT pg_temp.ok((public.staff_access_review_decide(pg_temp.yr(), pg_temp.qt(), 'staff', pg_temp.uid(3)::text, 'confirmed') ->> 'ok')::boolean, 'confirm staff C');
SELECT pg_temp.ok((public.staff_access_review_decide(pg_temp.yr(), pg_temp.qt(), 'team_admin', (SELECT id::text FROM team_members WHERE member_email = 'admin@acme.test'), 'confirmed') ->> 'ok')::boolean, 'confirm customer admin');
SELECT pg_temp.as_super();
SELECT pg_temp.ok((SELECT revoked_at IS NOT NULL FROM trusted_devices WHERE id = 'cccccccc-0000-0000-0000-000000000001'), 'device revoked_at set');
SELECT pg_temp.ok((SELECT revoked_at IS NOT NULL FROM api_keys WHERE id = 'dddddddd-0000-0000-0000-000000000001'), 'API key revoked_at set');

-- 4. last-active-staff guard: reviewer suspended, every other staff suspended or revoked, so revoking E would leave none active
SELECT pg_temp.as_super();
UPDATE profiles SET status = 'suspended' WHERE id IN (pg_temp.uid(1), pg_temp.uid(2), pg_temp.uid(3));
SELECT pg_temp.as_user(pg_temp.uid(1), pg_temp.stepup());
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_decide(%s,%s,''staff'',%L,''revoked'',''attempt to remove the last one'')', pg_temp.yr(), pg_temp.qt(), pg_temp.uid(5)), '42501', 'last_staff_user', 'the last active staff user cannot be revoked');
SELECT pg_temp.as_super();
UPDATE profiles SET status = 'active' WHERE id IN (pg_temp.uid(1), pg_temp.uid(2), pg_temp.uid(3));
SELECT pg_temp.ok((SELECT is_staff FROM profiles WHERE id = pg_temp.uid(5)), 'E is still staff after the refused revoke');
SELECT pg_temp.as_user(pg_temp.uid(1), pg_temp.stepup());
SELECT pg_temp.ok((public.staff_access_review_decide(pg_temp.yr(), pg_temp.qt(), 'staff', pg_temp.uid(5)::text, 'confirmed') ->> 'ok')::boolean, 'confirm staff E');

-- 5. sign-off ------------------------------------------------------------------------------
SELECT pg_temp.as_user(pg_temp.uid(1), pg_temp.stepup());
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_sign_off(%s,%s)', pg_temp.yr(), pg_temp.qt()), 'P0001', 'items_pending', 'sign-off refused while A''s own row is undecided');
SELECT pg_temp.as_user(pg_temp.uid(2), pg_temp.stepup());
SELECT pg_temp.ok((public.staff_access_review_decide(pg_temp.yr(), pg_temp.qt(), 'staff', pg_temp.uid(1)::text, 'confirmed') ->> 'ok')::boolean, 'B confirms A (separation of duties)');
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_sign_off(%s,%s)', pg_temp.yr(), pg_temp.qt()), '22023', 'exceptions_note_required', 'revocations require a sign-off note');
SELECT pg_temp.ok((public.staff_access_review_sign_off(pg_temp.yr(), pg_temp.qt(), 'one leaver, one device, one key removed') ->> 'outcome') = 'completed_with_exceptions', 'sign-off recorded with exceptions');
SELECT pg_temp.fails_with(format('SELECT public.staff_access_review_sign_off(%s,%s,''again, long enough'')', pg_temp.yr(), pg_temp.qt()), '23505', 'already_signed_off', 'one sign-off per period');
SELECT pg_temp.ok((SELECT count(*) FROM public.access_review_records) = 1 AND (SELECT items_revoked FROM public.access_review_records) = 3, 'staff can read the record (RLS) with correct counts');

-- 6. append-only for every role ---------------------------------------------------------------
SELECT pg_temp.as_super();
SELECT pg_temp.fails_with('UPDATE public.access_review_records SET outcome = ''completed''', '42501', 'append-only', 'records: UPDATE blocked, even for the table owner');
SELECT pg_temp.fails_with('DELETE FROM public.access_review_records', '42501', 'append-only', 'records: DELETE blocked');
SELECT pg_temp.fails_with('TRUNCATE public.access_review_records', '42501', 'append-only', 'records: TRUNCATE blocked');
SELECT pg_temp.fails_with('UPDATE public.access_review_decisions SET decision = ''confirmed''', '42501', 'append-only', 'decisions: UPDATE blocked');
SELECT pg_temp.fails_with('DELETE FROM public.access_review_decisions', '42501', 'append-only', 'decisions: DELETE blocked');
SELECT pg_temp.fails_with('TRUNCATE public.access_review_decisions', '42501', 'append-only', 'decisions: TRUNCATE blocked');

-- 7. due state and reminder claim (deterministic: explicit clocks in 2030; previous quarter = Q4 2029, due 2030-01-15 with grace 14 days)
SELECT pg_temp.ok((public.access_review_due_state() ->> 'state') IN ('due', 'overdue', 'completed'), 'due state is one of due/overdue/completed');
SELECT pg_temp.ok((public.access_review_due_state('2030-01-05 00:00+00') ->> 'state') = 'due', 'inside the grace period: due, not overdue');
SELECT pg_temp.ok((public.access_review_due_state('2030-02-01 00:00+00') ->> 'state') = 'overdue', 'after the grace period with no sign-off: overdue');
SELECT pg_temp.ok(public.access_review_claim_reminder('2030-01-05 00:00+00') IS NULL, 'no reminder while the review is not yet overdue');
SELECT pg_temp.ok(public.access_review_claim_reminder('2030-02-01 00:00+00') IS NOT NULL, 'first overdue run claims a reminder');
SELECT pg_temp.ok(public.access_review_claim_reminder('2030-02-01 01:00+00') IS NULL, 'a repeat inside the repeat window claims nothing (idempotent)');
SELECT public.access_review_release_reminder('2030-02-01 00:00+00', NULL);
SELECT pg_temp.ok(public.access_review_claim_reminder('2030-02-01 02:00+00') IS NOT NULL, 'after a failed send is released, the next run retries');
SELECT pg_temp.ok(public.access_review_claim_reminder('2030-02-10 00:00+00') IS NOT NULL, 'the reminder repeats after the repeat window');

ROLLBACK;
