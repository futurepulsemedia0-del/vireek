-- Deal Desk (/dashboard/deals): acquisition pipeline + due diligence. Purely additive.
-- Requires 20271115000000_acquisition_integration_toolkit.sql (can_manage_acquisitions, acq_audit, acq_touch_updated_at).

CREATE TABLE IF NOT EXISTS public.ma_deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  source text NOT NULL DEFAULT 'direct' CHECK (source IN ('broker','direct','referral','supplier','other')),
  stage smallint NOT NULL DEFAULT 0 CHECK (stage BETWEEN 0 AND 7),
  owner_label text CHECK (owner_label IS NULL OR char_length(owner_label) <= 80),
  ask_cents bigint CHECK (ask_cents BETWEEN 0 AND 100000000000),
  ebitda_cents bigint CHECK (ebitda_cents BETWEEN -100000000000 AND 100000000000),
  revenue_cents bigint CHECK (revenue_cents BETWEEN 0 AND 100000000000),
  multiple numeric(4,2) NOT NULL DEFAULT 4 CHECK (multiple BETWEEN 2 AND 8),
  adjustments_cents bigint NOT NULL DEFAULT 0 CHECK (adjustments_cents BETWEEN -100000000000 AND 100000000000),
  competitor_conflict boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
CREATE INDEX IF NOT EXISTS ma_deals_owner_idx ON public.ma_deals (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.ma_dd_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  deal_id uuid NOT NULL,
  category text NOT NULL CHECK (category IN ('fin','cus','con','ppl','eqp','cmp','tec')),
  template_key text CHECK (template_key IS NULL OR char_length(template_key) <= 40),
  title text CHECK (title IS NULL OR char_length(btrim(title)) BETWEEN 1 AND 200),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','missing')),
  red_flag boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (template_key IS NOT NULL OR title IS NOT NULL),
  UNIQUE (deal_id, template_key),
  -- The composite key makes it impossible to attach an item to another account's deal.
  FOREIGN KEY (deal_id, user_id) REFERENCES public.ma_deals (id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS ma_dd_items_deal_idx ON public.ma_dd_items (user_id, deal_id);

CREATE OR REPLACE FUNCTION public.ma_seed_dd()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.ma_dd_items (user_id, deal_id, category, template_key)
  SELECT NEW.user_id, NEW.id, split_part(k, '_', 1), k
    FROM unnest(ARRAY['fin_pl','fin_tax','fin_addbacks','cus_concentration','cus_retention','cus_list',
      'con_customer','con_vendor','con_lease','ppl_roster','ppl_comp','ppl_keyperson','eqp_titles','eqp_condition',
      'eqp_inventory','cmp_license','cmp_insurance','cmp_safety','tec_systems','tec_phones','tec_data']) AS k;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.ma_deal_audit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.acq_audit(OLD.user_id, 'ma_deal_deleted', OLD.id::text, jsonb_build_object('stage', OLD.stage));
    RETURN OLD;
  END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage THEN
    PERFORM public.acq_audit(NEW.user_id, 'ma_stage_changed', NEW.id::text, jsonb_build_object('from', OLD.stage, 'to', NEW.stage));
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ma_seed_dd() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ma_deal_audit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ma_seed ON public.ma_deals;
CREATE TRIGGER trg_ma_seed AFTER INSERT ON public.ma_deals FOR EACH ROW EXECUTE FUNCTION public.ma_seed_dd();
DROP TRIGGER IF EXISTS trg_ma_audit ON public.ma_deals;
CREATE TRIGGER trg_ma_audit AFTER UPDATE OR DELETE ON public.ma_deals FOR EACH ROW EXECUTE FUNCTION public.ma_deal_audit();
DROP TRIGGER IF EXISTS trg_ma_deals_touch ON public.ma_deals;
CREATE TRIGGER trg_ma_deals_touch BEFORE UPDATE ON public.ma_deals FOR EACH ROW EXECUTE FUNCTION public.acq_touch_updated_at();
DROP TRIGGER IF EXISTS trg_ma_dd_touch ON public.ma_dd_items;
CREATE TRIGGER trg_ma_dd_touch BEFORE UPDATE ON public.ma_dd_items FOR EACH ROW EXECUTE FUNCTION public.acq_touch_updated_at();

ALTER TABLE public.ma_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ma_dd_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ma_deals, public.ma_dd_items FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ma_deals, public.ma_dd_items TO authenticated;
DROP POLICY IF EXISTS ma_all ON public.ma_deals;
CREATE POLICY ma_all ON public.ma_deals FOR ALL TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.can_manage_acquisitions())
  WITH CHECK (user_id = public.get_account_owner_id() AND public.can_manage_acquisitions());
DROP POLICY IF EXISTS ma_all ON public.ma_dd_items;
CREATE POLICY ma_all ON public.ma_dd_items FOR ALL TO authenticated
  USING (user_id = public.get_account_owner_id() AND public.can_manage_acquisitions())
  WITH CHECK (user_id = public.get_account_owner_id() AND public.can_manage_acquisitions());

-- Rollback (destroys pipeline data):
--   DROP TABLE public.ma_dd_items, public.ma_deals; DROP FUNCTION public.ma_seed_dd(), public.ma_deal_audit();
