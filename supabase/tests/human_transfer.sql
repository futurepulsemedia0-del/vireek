-- supabase/tests/human_transfer.sql
-- Plain-SQL assertions (no pgTAP). Run on a scratch/staging DB AFTER migration 20290403000001:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/human_transfer.sql
-- One transaction, rolled back. Prints NOTICE 'PASS: ...' per check. NOT RUN in the authoring sandbox (no Postgres).
-- NOTE: calls has foreign keys / NOT NULL columns I could not enumerate offline; if the fixture INSERT below fails,
-- add the missing required columns to it (the assertions themselves do not depend on them).

BEGIN;

DO $$
DECLARE
  u uuid; c uuid; n integer; ts1 timestamptz; ts2 timestamptz; r text;
BEGIN
  SELECT id INTO u FROM auth.users LIMIT 1;
  IF u IS NULL THEN RAISE EXCEPTION 'FAIL: fixture needs at least one auth.users row'; END IF;

  -- 1. insert without the flag: no stamp, no notification
  INSERT INTO public.calls (user_id, caller_phone, caller_name, vapi_call_id)
  VALUES (u, '+15550001111', 'Test Caller', 'ht-test-1') RETURNING id INTO c;
  IF (SELECT human_transfer_requested_at FROM public.calls WHERE id = c) IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: stamped without the flag';
  END IF;
  SELECT count(*) INTO n FROM public.notifications WHERE user_id = u AND type = 'human_transfer_request';
  IF n <> 0 THEN RAISE EXCEPTION 'FAIL: notified without the flag'; END IF;
  RAISE NOTICE 'PASS: no stamp / notification while the flag is false';

  -- 2. false -> true: stamped by the server, exactly one notification
  UPDATE public.calls SET human_transfer_requested = true, human_transfer_reason = 'wants billing',
         human_transfer_requested_at = '2000-01-01'::timestamptz WHERE id = c;
  SELECT human_transfer_requested_at INTO ts1 FROM public.calls WHERE id = c;
  IF ts1 IS NULL OR ts1 < now() - interval '1 minute' THEN RAISE EXCEPTION 'FAIL: client-supplied timestamp was kept (%)', ts1; END IF;
  SELECT count(*) INTO n FROM public.notifications WHERE user_id = u AND type = 'human_transfer_request';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: expected 1 notification, got %', n; END IF;
  RAISE NOTICE 'PASS: server-stamped time and one notification on false -> true';

  -- 3. retry (true -> true): timestamp and reason preserved, no second notification
  PERFORM pg_sleep(0.05);
  UPDATE public.calls SET human_transfer_requested = true, human_transfer_reason = NULL WHERE id = c;
  SELECT human_transfer_requested_at, human_transfer_reason INTO ts2, r FROM public.calls WHERE id = c;
  IF ts2 <> ts1 THEN RAISE EXCEPTION 'FAIL: timestamp changed on retry'; END IF;
  IF r IS DISTINCT FROM 'wants billing' THEN RAISE EXCEPTION 'FAIL: reason lost on retry (%)', r; END IF;
  SELECT count(*) INTO n FROM public.notifications WHERE user_id = u AND type = 'human_transfer_request';
  IF n <> 1 THEN RAISE EXCEPTION 'FAIL: retry created another notification (%)', n; END IF;
  RAISE NOTICE 'PASS: retry keeps time and reason and does not re-notify';

  -- 4. constraints
  BEGIN
    UPDATE public.calls SET human_transfer_reason = repeat('x', 301) WHERE id = c;
    RAISE EXCEPTION 'FAIL: 301-char reason accepted';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'PASS: reason capped at 300'; END;
  BEGIN
    UPDATE public.calls SET transfer_destination_kind = 'guess' WHERE id = c;
    RAISE EXCEPTION 'FAIL: unknown destination kind accepted';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'PASS: destination kind constrained'; END;

  -- 5. direct insert with the flag set notifies once
  INSERT INTO public.calls (user_id, caller_phone, vapi_call_id, human_transfer_requested)
  VALUES (u, '+15550002222', 'ht-test-2', true);
  SELECT count(*) INTO n FROM public.notifications WHERE user_id = u AND type = 'human_transfer_request';
  IF n <> 2 THEN RAISE EXCEPTION 'FAIL: insert-with-flag did not notify (%)', n; END IF;
  RAISE NOTICE 'PASS: insert with the flag notifies';

  -- 6. trigger function is not executable by clients
  IF has_function_privilege('authenticated', 'public.notify_on_human_transfer_request()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: notify function executable by authenticated';
  END IF;
  RAISE NOTICE 'PASS: notify function not executable by clients';
END
$$;

ROLLBACK;
