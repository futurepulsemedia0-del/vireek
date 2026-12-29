-- Human review verdicts for AI-handled calls.
CREATE TABLE IF NOT EXISTS public.call_reviews (
  call_id         uuid PRIMARY KEY REFERENCES public.calls(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL,
  verdict         text NOT NULL CHECK (verdict IN ('confirmed','corrected')),
  previous_status text NOT NULL,
  new_status      text NOT NULL,
  reviewed_by     uuid NOT NULL DEFAULT auth.uid(),
  reviewed_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.call_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.call_reviews FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.call_reviews TO authenticated;

DROP POLICY IF EXISTS call_reviews_select ON public.call_reviews;
CREATE POLICY call_reviews_select ON public.call_reviews FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());
DROP POLICY IF EXISTS call_reviews_insert ON public.call_reviews;
CREATE POLICY call_reviews_insert ON public.call_reviews FOR INSERT TO authenticated
  WITH CHECK (user_id = public.get_account_owner_id() AND reviewed_by = auth.uid()
    AND EXISTS (SELECT 1 FROM public.calls c WHERE c.id = call_id AND c.user_id = call_reviews.user_id));
DROP POLICY IF EXISTS call_reviews_update ON public.call_reviews;
CREATE POLICY call_reviews_update ON public.call_reviews FOR UPDATE TO authenticated
  USING (user_id = public.get_account_owner_id())
  WITH CHECK (user_id = public.get_account_owner_id() AND reviewed_by = auth.uid());

-- Atomic confirm/correct. SECURITY INVOKER: the existing RLS on calls still applies.
CREATE OR REPLACE FUNCTION public.review_call(p_call_id uuid, p_status text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE v_old text; v_owner uuid;
BEGIN
  IF p_status NOT IN ('new_lead','booked','missed','callback_requested','spam') THEN
    RAISE EXCEPTION 'invalid status' USING ERRCODE = '22023';
  END IF;
  SELECT status, user_id INTO v_old, v_owner FROM calls WHERE id = p_call_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'call not found' USING ERRCODE = '42501'; END IF;
  IF v_old IS DISTINCT FROM p_status THEN
    UPDATE calls SET status = p_status WHERE id = p_call_id;
  END IF;
  INSERT INTO call_reviews (call_id, user_id, verdict, previous_status, new_status)
  VALUES (p_call_id, v_owner, CASE WHEN v_old = p_status THEN 'confirmed' ELSE 'corrected' END, v_old, p_status)
  ON CONFLICT (call_id) DO UPDATE SET verdict = EXCLUDED.verdict, previous_status = EXCLUDED.previous_status,
    new_status = EXCLUDED.new_status, reviewed_by = auth.uid(), reviewed_at = now();
END $$;
REVOKE ALL ON FUNCTION public.review_call(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_call(uuid, text) TO authenticated;
