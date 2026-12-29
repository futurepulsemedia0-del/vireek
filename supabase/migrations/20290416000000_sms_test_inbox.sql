-- SMS test inbox: while a window is open, customer SMS are captured instead of sent. The window expires by itself.
CREATE TABLE IF NOT EXISTS public.sms_test_windows (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS public.sms_test_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  to_number text NOT NULL,
  body text NOT NULL,
  source text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sms_test_outbox_user ON public.sms_test_outbox (user_id, created_at DESC);
ALTER TABLE public.sms_test_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_test_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sms_test_windows, public.sms_test_outbox FROM anon, authenticated;
GRANT SELECT ON public.sms_test_windows, public.sms_test_outbox TO authenticated;
-- Message text and phone numbers: account owner only.
DROP POLICY IF EXISTS "owner_reads_sms_window" ON public.sms_test_windows;
CREATE POLICY "owner_reads_sms_window" ON public.sms_test_windows FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "owner_reads_sms_outbox" ON public.sms_test_outbox;
CREATE POLICY "owner_reads_sms_outbox" ON public.sms_test_outbox FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.set_sms_test_window(p_on boolean)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_until timestamptz;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM public.get_account_owner_id() THEN
    RAISE EXCEPTION 'OWNER_ONLY';
  END IF;
  v_until := CASE WHEN p_on THEN now() + interval '1 hour' ELSE now() END;
  INSERT INTO sms_test_windows (user_id, expires_at) VALUES (auth.uid(), v_until)
  ON CONFLICT (user_id) DO UPDATE SET expires_at = EXCLUDED.expires_at;
  RETURN v_until;
END;
$$;
REVOKE ALL ON FUNCTION public.set_sms_test_window(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_sms_test_window(boolean) TO authenticated;

-- Called by the send path (service role). true = captured, do not send.
CREATE OR REPLACE FUNCTION public.capture_test_sms(p_user uuid, p_to text, p_body text, p_source text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM sms_test_windows WHERE user_id = p_user AND expires_at > now()) THEN RETURN false; END IF;
  INSERT INTO sms_test_outbox (user_id, to_number, body, source) VALUES (p_user, p_to, p_body, p_source);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.capture_test_sms(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.capture_test_sms(uuid, text, text, text) TO service_role;
