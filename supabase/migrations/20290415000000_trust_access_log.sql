-- Append-only trail of consent and link changes, written only by triggers.
CREATE TABLE IF NOT EXISTS public.trust_access_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  technician_id uuid REFERENCES public.team_members(id) ON DELETE SET NULL,
  subject_type text NOT NULL,
  actor_id uuid,
  action text NOT NULL CHECK (action IN ('consent_granted', 'consent_revoked', 'link_created', 'link_revoked')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_trust_access_log_owner ON public.trust_access_log (account_owner_id, created_at DESC);
ALTER TABLE public.trust_access_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tal_select ON public.trust_access_log;
CREATE POLICY tal_select ON public.trust_access_log FOR SELECT TO authenticated
  USING (account_owner_id = public.get_account_owner_id()
         AND (public.identity_is_manager() OR technician_id = public.get_my_team_member_id()));
REVOKE ALL ON public.trust_access_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.trust_access_log TO authenticated;

CREATE OR REPLACE FUNCTION public.trust_access_log_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := CASE TG_TABLE_NAME WHEN 'reputation_consents' THEN 'consent_granted' ELSE 'link_created' END;
  ELSIF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
    v_action := CASE TG_TABLE_NAME WHEN 'reputation_consents' THEN 'consent_revoked' ELSE 'link_revoked' END;
  ELSE
    RETURN NEW;
  END IF;
  INSERT INTO public.trust_access_log (account_owner_id, technician_id, subject_type, actor_id, action)
  VALUES (NEW.account_owner_id, NEW.technician_id, NEW.subject_type, auth.uid(), v_action);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.trust_access_log_write() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_tal_consents ON public.reputation_consents;
CREATE TRIGGER trg_tal_consents AFTER INSERT OR UPDATE ON public.reputation_consents
  FOR EACH ROW EXECUTE FUNCTION public.trust_access_log_write();
DROP TRIGGER IF EXISTS trg_tal_credentials ON public.reputation_credentials;
CREATE TRIGGER trg_tal_credentials AFTER INSERT OR UPDATE ON public.reputation_credentials
  FOR EACH ROW EXECUTE FUNCTION public.trust_access_log_write();
