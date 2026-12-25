-- Send ledger used by sendTemplate for exactly-once claiming. Service role only. Safe to re-run.
CREATE TABLE IF NOT EXISTS public.email_sends (
  dedupe_hash text PRIMARY KEY,
  template_key text NOT NULL,
  account_owner_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_sends_owner_idx ON public.email_sends (account_owner_id, created_at DESC);

ALTER TABLE public.email_sends ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_sends FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_email_send(p_key text, p_template text, p_owner uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO email_sends AS e (dedupe_hash, template_key, account_owner_id)
  VALUES (p_key, p_template, p_owner)
  ON CONFLICT (dedupe_hash) DO UPDATE
    SET status = 'sending', attempts = e.attempts + 1, updated_at = now()
    WHERE e.attempts < 5
      AND (e.status = 'failed' OR (e.status = 'sending' AND e.updated_at < now() - interval '10 minutes'));
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION public.finish_email_send(p_key text, p_status text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE email_sends SET status = p_status, updated_at = now() WHERE dedupe_hash = p_key;
$$;

REVOKE ALL ON FUNCTION public.claim_email_send(text, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_email_send(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_email_send(text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_email_send(text, text) TO service_role;
