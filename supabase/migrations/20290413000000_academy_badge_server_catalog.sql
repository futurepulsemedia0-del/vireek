/*
  # Academy badge: the server decides what "complete" means

  Before: award_academy_badge_if_complete() trusted p_total_lessons from the
  client, so calling it with 0 awarded the badge, and any lesson_id string
  counted towards the total.

  After: only ids in the curriculum count and the client argument is ignored.
  The signature is unchanged, so already-loaded clients keep working.

  Keep academy_lesson_ids() in sync with src/lib/academy.ts
  (src/lib/academyProgress.test.ts fails when they differ).

  Rollback: re-run the function body from
  20261007000000_academy_completion_badge.sql, then
  DROP FUNCTION public.academy_lesson_ids();
*/

CREATE OR REPLACE FUNCTION public.academy_lesson_ids()
RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT ARRAY[
    'welcome', 'business-profile', 'call-forwarding', 'first-test-call',
    'dispatch-board', 'price-book', 'reviews-memberships'
  ]::text[];
$$;

CREATE OR REPLACE FUNCTION public.award_academy_badge_if_complete(p_total_lessons integer)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  inserted integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;

  IF (
    SELECT count(*) FROM public.academy_progress
    WHERE user_id = auth.uid() AND lesson_id = ANY (public.academy_lesson_ids())
  ) < cardinality(public.academy_lesson_ids()) THEN
    RETURN false;
  END IF;

  -- Single statement: two concurrent calls cannot both report a new award.
  INSERT INTO public.academy_badges (user_id) VALUES (auth.uid()) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.award_academy_badge_if_complete(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.award_academy_badge_if_complete(integer) TO authenticated;
