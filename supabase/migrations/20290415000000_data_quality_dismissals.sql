-- Data Quality inbox: "dismiss with reason", one row per account and check.
CREATE OR REPLACE FUNCTION public.can_view_data_quality()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT
    EXISTS (SELECT 1 FROM public.profiles p
             WHERE p.id = auth.uid() AND p.role = 'owner' AND p.id = public.get_account_owner_id())
    OR EXISTS (
      SELECT 1 FROM public.team_members tm
      LEFT JOIN public.custom_roles cr ON cr.id = tm.custom_role_id
      WHERE tm.user_id = auth.uid()
        AND public.team_member_is_live(tm.invite_status, tm.deactivated_at)
        AND tm.account_owner_id = public.get_account_owner_id()
        AND (COALESCE(tm.permissions ->> 'can_view_billing', 'false') = 'true'
          OR COALESCE(cr.permissions ->> 'can_view_billing', 'false') = 'true'));
$$;
REVOKE ALL ON FUNCTION public.can_view_data_quality() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_data_quality() TO authenticated;

CREATE TABLE IF NOT EXISTS public.data_quality_dismissals (
  account_owner_id uuid NOT NULL DEFAULT public.get_account_owner_id() REFERENCES public.profiles(id) ON DELETE CASCADE,
  check_kind text NOT NULL CHECK (check_kind IN
    ('missing_phone','missing_address','missing_email','unmatched_equipment','job_without_cost','no_consent')),
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 500),
  affected_count integer NOT NULL CHECK (affected_count >= 0),
  dismissed_by uuid NOT NULL DEFAULT auth.uid(),
  dismissed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_owner_id, check_kind)
);
ALTER TABLE public.data_quality_dismissals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.data_quality_dismissals FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.data_quality_dismissals TO authenticated;

DROP POLICY IF EXISTS dq_dismissals_access ON public.data_quality_dismissals;
CREATE POLICY dq_dismissals_access ON public.data_quality_dismissals FOR ALL TO authenticated
  USING (account_owner_id = public.get_account_owner_id() AND public.can_view_data_quality())
  WITH CHECK (account_owner_id = public.get_account_owner_id() AND public.can_view_data_quality()
              AND dismissed_by = auth.uid());
