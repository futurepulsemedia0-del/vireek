CREATE TABLE IF NOT EXISTS public.portal_studio_config (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  config     jsonb NOT NULL CHECK (jsonb_typeof(config) = 'object' AND pg_column_size(config) < 4096),
  version    integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.portal_studio_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.portal_studio_config FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.portal_studio_config TO authenticated;

CREATE OR REPLACE FUNCTION public.portal_studio_can_edit(p_owner uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() = p_owner OR EXISTS (
    SELECT 1 FROM public.team_members tm
    WHERE tm.account_owner_id = p_owner
      AND p_owner = public.get_account_owner_id()
      AND tm.member_email = (SELECT email FROM auth.users WHERE id = auth.uid())
      AND coalesce((tm.permissions ->> 'can_edit_business_profile')::boolean, false));
$$;
REVOKE ALL ON FUNCTION public.portal_studio_can_edit(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.portal_studio_can_edit(uuid) TO authenticated;

CREATE POLICY psc_read ON public.portal_studio_config FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());
CREATE POLICY psc_insert ON public.portal_studio_config FOR INSERT TO authenticated
  WITH CHECK (public.portal_studio_can_edit(user_id));
CREATE POLICY psc_update ON public.portal_studio_config FOR UPDATE TO authenticated
  USING (public.portal_studio_can_edit(user_id)) WITH CHECK (public.portal_studio_can_edit(user_id));

-- Rollback: DROP TABLE public.portal_studio_config; DROP FUNCTION public.portal_studio_can_edit(uuid);
