-- Unsubscribe token for marketing-campaign emails, reusing the existing public unsubscribe page.
ALTER TABLE public.marketing_campaign_enrollments
  ADD COLUMN IF NOT EXISTS unsubscribe_token uuid NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS marketing_campaign_enrollments_unsub_token_idx
  ON public.marketing_campaign_enrollments (unsubscribe_token);

CREATE OR REPLACE FUNCTION public.marketing_unsubscribe(p_token uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r marketing_campaign_enrollments%ROWTYPE;
BEGIN
  SELECT * INTO r FROM marketing_campaign_enrollments WHERE unsubscribe_token = p_token;
  IF NOT FOUND OR r.contact_email IS NULL THEN RETURN NULL; END IF;

  INSERT INTO email_suppressions (user_id, email, reason)
  VALUES (r.user_id, lower(trim(r.contact_email)), 'unsubscribe')
  ON CONFLICT (user_id, email) DO NOTHING;

  IF r.customer_id IS NOT NULL THEN
    UPDATE customers SET marketing_opt_in = false WHERE id = r.customer_id AND user_id = r.user_id;
  END IF;
  RETURN r.contact_email;
END $$;

REVOKE ALL ON FUNCTION public.marketing_unsubscribe(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.marketing_unsubscribe(uuid) TO service_role;
