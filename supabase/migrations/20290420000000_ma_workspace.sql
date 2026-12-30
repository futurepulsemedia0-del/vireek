/*
  # M&A Workspace — /dashboard/ma-workspace
  Pre-close deal tracking: targets (pipeline + valuation inputs), due-diligence checklist and red flags.
  Additive and idempotent. Requires 20271115000000_acquisition_integration_toolkit.sql.
  Tenant: user_id = get_account_owner_id(); read and write need can_manage_acquisitions().
  Rollback: DROP FUNCTION public.ma_close_target(uuid, date);
            DROP TABLE public.ma_red_flags, public.ma_dd_items, public.ma_targets;
            DROP FUNCTION public.ma_seed_dd_items(), public.ma_guard_target();
*/
DO $$
BEGIN
  IF to_regclass('public.acquisitions') IS NULL THEN
    RAISE EXCEPTION 'M&A workspace: apply 20271115000000_acquisition_integration_toolkit.sql first.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.ma_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  stage smallint NOT NULL DEFAULT 0 CHECK (stage BETWEEN 0 AND 7),
  source text NOT NULL DEFAULT 'direct' CHECK (source IN ('broker', 'direct', 'referral', 'supplier')),
  owner_label text CHECK (owner_label IS NULL OR char_length(owner_label) <= 80),
  ask_cents bigint CHECK (ask_cents IS NULL OR ask_cents BETWEEN 0 AND 100000000000000),
  revenue_cents bigint CHECK (revenue_cents IS NULL OR revenue_cents BETWEEN 0 AND 100000000000000),
  ebitda_cents bigint CHECK (ebitda_cents IS NULL OR ebitda_cents BETWEEN -100000000000000 AND 100000000000000),
  multiple numeric(4, 2) NOT NULL DEFAULT 4 CHECK (multiple BETWEEN 2 AND 8),
  adjustments_cents bigint NOT NULL DEFAULT 0 CHECK (adjustments_cents BETWEEN -100000000000000 AND 100000000000000),
  competitor_overlap boolean NOT NULL DEFAULT false,
  acquisition_id uuid REFERENCES public.acquisitions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ma_targets_name ON public.ma_targets (user_id, lower(btrim(name)));

CREATE TABLE IF NOT EXISTS public.ma_dd_items (
  target_id uuid NOT NULL,
  user_id uuid NOT NULL,
  category text NOT NULL CHECK (category IN ('fin', 'cus', 'con', 'ppl', 'eqp', 'cmp', 'tec')),
  item_no smallint NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'missing')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (target_id, category, item_no),
  FOREIGN KEY (target_id, user_id) REFERENCES public.ma_targets (id, user_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.ma_red_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_id uuid NOT NULL,
  user_id uuid NOT NULL DEFAULT public.get_account_owner_id(),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 300),
  resolved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (target_id, user_id) REFERENCES public.ma_targets (id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_ma_red_flags_target ON public.ma_red_flags (target_id, user_id);

-- "Closed" (7) is only reachable through ma_close_target(), which links a real acquisition.
CREATE OR REPLACE FUNCTION public.ma_guard_target() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.stage = 7 AND (TG_OP = 'INSERT' OR OLD.stage <> 7) AND NEW.acquisition_id IS NULL THEN
    RAISE EXCEPTION 'ma_close_required' USING ERRCODE = '22023';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_ma_guard_target ON public.ma_targets;
CREATE TRIGGER trg_ma_guard_target BEFORE INSERT OR UPDATE ON public.ma_targets
  FOR EACH ROW EXECUTE FUNCTION public.ma_guard_target();

-- Every target gets the same checklist (item counts mirror DD_TEMPLATE in src/lib/maWorkspace.ts).
CREATE OR REPLACE FUNCTION public.ma_seed_dd_items() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.ma_dd_items (target_id, user_id, category, item_no)
  SELECT NEW.id, NEW.user_id, c.category, g.n
  FROM (VALUES ('fin', 9), ('cus', 8), ('con', 6), ('ppl', 6), ('eqp', 5), ('cmp', 5), ('tec', 4)) AS c(category, total)
  CROSS JOIN LATERAL generate_series(1, c.total) AS g(n)
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.ma_seed_dd_items() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_ma_seed_dd ON public.ma_targets;
CREATE TRIGGER trg_ma_seed_dd AFTER INSERT ON public.ma_targets
  FOR EACH ROW EXECUTE FUNCTION public.ma_seed_dd_items();

ALTER TABLE public.ma_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ma_dd_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ma_red_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ma_targets_all ON public.ma_targets;
CREATE POLICY ma_targets_all ON public.ma_targets FOR ALL TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.can_manage_acquisitions()))
  WITH CHECK (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.can_manage_acquisitions()));
DROP POLICY IF EXISTS ma_dd_items_all ON public.ma_dd_items;
CREATE POLICY ma_dd_items_all ON public.ma_dd_items FOR ALL TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.can_manage_acquisitions()))
  WITH CHECK (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.can_manage_acquisitions()));
DROP POLICY IF EXISTS ma_red_flags_all ON public.ma_red_flags;
CREATE POLICY ma_red_flags_all ON public.ma_red_flags FOR ALL TO authenticated
  USING (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.can_manage_acquisitions()))
  WITH CHECK (user_id = (SELECT public.get_account_owner_id()) AND (SELECT public.can_manage_acquisitions()));

-- Column grants: clients can never set user_id or acquisition_id on update.
REVOKE ALL ON public.ma_targets, public.ma_dd_items, public.ma_red_flags FROM anon, authenticated;
GRANT SELECT, DELETE ON public.ma_targets TO authenticated;
GRANT INSERT (name, stage, source, owner_label, ask_cents, revenue_cents, ebitda_cents, competitor_overlap) ON public.ma_targets TO authenticated;
GRANT UPDATE (name, stage, source, owner_label, ask_cents, revenue_cents, ebitda_cents, multiple, adjustments_cents, competitor_overlap) ON public.ma_targets TO authenticated;
GRANT SELECT ON public.ma_dd_items TO authenticated;
GRANT UPDATE (status, updated_at) ON public.ma_dd_items TO authenticated;
GRANT SELECT, DELETE ON public.ma_red_flags TO authenticated;
GRANT INSERT (target_id, body) ON public.ma_red_flags TO authenticated;
GRANT UPDATE (resolved) ON public.ma_red_flags TO authenticated;

-- Atomic and idempotent: close the deal and create its integration plan once.
CREATE OR REPLACE FUNCTION public.ma_close_target(p_target uuid, p_close_date date)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  t public.ma_targets%ROWTYPE;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL OR NOT public.can_manage_acquisitions() THEN
    RAISE EXCEPTION 'acq_forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO t FROM public.ma_targets WHERE id = p_target AND user_id = v_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'acq_not_found' USING ERRCODE = 'P0002'; END IF;
  IF t.acquisition_id IS NOT NULL THEN RETURN t.acquisition_id; END IF;
  v_id := public.create_acquisition(btrim(t.name), NULL::text, p_close_date, 'external', NULL::uuid, NULL::uuid, NULL::uuid,
                                    t.ask_cents, 'USD', NULL::text);
  UPDATE public.ma_targets SET acquisition_id = v_id, stage = 7 WHERE id = t.id;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.ma_close_target(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ma_close_target(uuid, date) TO authenticated;
