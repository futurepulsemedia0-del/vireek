-- One row per customer, portal tab and day: no duplicates, bounded growth.
CREATE TABLE IF NOT EXISTS public.portal_tab_views (
  user_id     uuid NOT NULL,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  tab         text NOT NULL CHECK (tab IN ('jobs','quotes','equipment','referral','request','profile')),
  day         date NOT NULL DEFAULT current_date,
  PRIMARY KEY (customer_id, tab, day)
);
CREATE INDEX IF NOT EXISTS idx_portal_tab_views_owner ON public.portal_tab_views(user_id, day);
ALTER TABLE public.portal_tab_views ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.portal_tab_views FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_portal_tab_view(p_token uuid, p_tab text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.portal_tab_views (user_id, customer_id, tab)
  SELECT c.user_id, c.id, p_tab FROM public.customers c
  WHERE c.portal_token = p_token AND p_tab IN ('jobs','quotes','equipment','referral','request','profile')
  ON CONFLICT DO NOTHING;
$$;

CREATE OR REPLACE FUNCTION public.get_portal_tab_stats() RETURNS TABLE (tab text, customers bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.tab, count(DISTINCT v.customer_id) FROM public.portal_tab_views v
  WHERE v.user_id = public.get_account_owner_id() AND v.day > current_date - 30
  GROUP BY v.tab;
$$;

REVOKE ALL ON FUNCTION public.log_portal_tab_view(uuid, text), public.get_portal_tab_stats() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.log_portal_tab_view(uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_portal_tab_stats() TO authenticated;
-- Rollback: DROP both functions, then DROP TABLE public.portal_tab_views;
