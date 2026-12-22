/*
  Atomic append of a front-door arrival to a pending carrier-forwarding check.
  Before: the front door read `arrivals`, appended in memory and wrote the whole array back, so two concurrent
  arrivals could overwrite each other. This function appends inside one UPDATE (row lock held by Postgres).
  Returns the new array, or NULL when the check is no longer pending or already holds 20 arrivals
  (a bound against a flood of calls to the number while a test is pending).
  Rollback: supabase/rollback/20290410000002_voice_forward_arrival_append.rollback.sql
*/
CREATE OR REPLACE FUNCTION public.voice_forward_check_append_arrival(p_id uuid, p_arrival jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v jsonb;
BEGIN
  IF p_arrival IS NULL OR jsonb_typeof(p_arrival) <> 'object' THEN
    RAISE EXCEPTION 'arrival must be a json object' USING ERRCODE = '22023';
  END IF;
  UPDATE public.voice_forward_checks
     SET arrivals = arrivals || jsonb_build_array(p_arrival)
   WHERE id = p_id AND status = 'pending' AND jsonb_array_length(arrivals) < 20
  RETURNING arrivals INTO v;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.voice_forward_check_append_arrival(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voice_forward_check_append_arrival(uuid, jsonb) TO service_role;
