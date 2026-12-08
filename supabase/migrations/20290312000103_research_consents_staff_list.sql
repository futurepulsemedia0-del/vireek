/*
  # Staff list of research recruiting consents (with account details)

  Why a separate RPC: staff can read research_recruit_consents through RLS, but not the owning account's company
  name and email (profiles RLS hides other tenants from staff). The staff screen needs both to show who agreed.
  Same pattern as staff_list_pilots() / staff_list_design_partners().

  Staff only. Customers cannot call it and cannot see their own consent record.
  Depends on 20290312000102_research_insights.sql.

  Rollback: DROP FUNCTION public.staff_list_research_consents();
*/

CREATE OR REPLACE FUNCTION public.staff_list_research_consents()
RETURNS TABLE (
  id uuid, tenant_id uuid, status text, scope text[], evidence text, granted_at timestamptz,
  status_changed_at timestamptz, last_contacted_on date, notes text,
  company_name text, email text, plan text, updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
BEGIN
  IF NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT c.id, c.tenant_id, c.status, c.scope, c.evidence, c.granted_at,
         c.status_changed_at, c.last_contacted_on, c.notes,
         p.company_name, p.email, p.plan, c.updated_at
    FROM research_recruit_consents c
    LEFT JOIN profiles p ON p.id = c.tenant_id
   ORDER BY CASE c.status WHEN 'granted' THEN 0 WHEN 'requested' THEN 1 WHEN 'revoked' THEN 2 ELSE 3 END,
            c.last_contacted_on NULLS FIRST, c.updated_at DESC
   LIMIT 500;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_list_research_consents() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_list_research_consents() TO authenticated;
