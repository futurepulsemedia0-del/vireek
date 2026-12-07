/*
# Vireek's own sales pipeline: deal source, deal owner and a staff-only forecast read

## Why
Vireek tracks its own deals in the EXISTING CRM module (crm_deals + crm_pipeline_stages, migration
20290306000100_sales_pipeline.sql; page /dashboard/sales-pipeline) inside a Vireek-owned account. That module has
stages, amount, expected close (close_date) and a stage-weighted forecast, but no deal SOURCE, no deal OWNER, and
staff cannot reach it (staff have no RLS access to tenant tables, by design: 20270504000000_staff_account_explorer.sql).
HubSpot is NOT used: that integration was retired on purpose (20290308000000_retire_hubspot_integration.sql).
No second deals table is created.

## What this adds (additive; no existing row or behaviour changes)
- crm_deals.source          nullable; controlled vocabulary (inbound, outbound, referral, partner, event, other).
- crm_deals.owner_user_id   nullable; must be the account owner or a member of that account. Defaults to the creating
                            user when that user belongs to the account; stays NULL otherwise (CRM sync, service role).
- crm_deals_owner_guard()   BEFORE trigger enforcing the owner rule above.
- staff_sales_pipeline(p_account uuid DEFAULT NULL)
                            SECURITY DEFINER, read-only, staff only. Returns {accounts, account, stages, deals} for ONE
                            account whose owner is a Vireek staff member (profiles.is_staff). A customer account can
                            never be selected, so this is not a way to read tenant data.

## Security model
1. Tenant scoping is unchanged: crm_deals RLS (user_id = get_account_owner_id()).
2. The function raises 42501 unless auth.uid() is a staff member; and unless the chosen account's owner is staff too.
3. Output has only business fields of the deals (no contact data) plus the owner's display name.
4. The function reads and does not write, so it adds no audit row. Reads of Vireek's OWN account are not customer
   access; the staff access log is for customer accounts.
5. EXECUTE is revoked from PUBLIC and anon.

## Known limits (deliberate)
- "Vireek's account" is whichever account(s) are owned by a staff profile. Make sure the sales account is owned by a
  staff user [TODO(owner): confirm which account and owner].
- Only the 1,001 most recently updated deals are returned (the page shows 1,000 and says so).

## Requires
crm_deals, crm_pipeline_stages (20290306000100_sales_pipeline.sql), team_members(user_id, account_owner_id, member_name),
profiles(is_staff, full_name, company_name), is_vireek_staff(uuid), auth.users.

## Rollback (manual; the columns hold data: export first)
DROP FUNCTION IF EXISTS public.staff_sales_pipeline(uuid);
DROP TRIGGER IF EXISTS trg_crm_deals_owner_guard ON public.crm_deals;
DROP FUNCTION IF EXISTS public.crm_deals_owner_guard();
DROP INDEX IF EXISTS public.idx_crm_deals_user_owner;
ALTER TABLE public.crm_deals DROP CONSTRAINT IF EXISTS crm_deals_source_vocab;
ALTER TABLE public.crm_deals DROP COLUMN IF EXISTS owner_user_id;
ALTER TABLE public.crm_deals DROP COLUMN IF EXISTS source;
*/

DO $$
BEGIN
  IF to_regclass('public.crm_deals') IS NULL
     OR to_regclass('public.crm_pipeline_stages') IS NULL
     OR to_regclass('public.team_members') IS NULL
     OR to_regclass('public.profiles') IS NULL
     OR to_regprocedure('public.is_vireek_staff(uuid)') IS NULL THEN
    RAISE EXCEPTION 'sales_pipeline_source_owner: prerequisites missing (crm_deals, crm_pipeline_stages, team_members, profiles, is_vireek_staff); run 20290306000100_sales_pipeline.sql first';
  END IF;
END $$;

-- 1. Columns ------------------------------------------------------------------------------------------
ALTER TABLE public.crm_deals ADD COLUMN IF NOT EXISTS source text;
ALTER TABLE public.crm_deals ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'crm_deals_source_vocab' AND conrelid = 'public.crm_deals'::regclass
  ) THEN
    ALTER TABLE public.crm_deals
      ADD CONSTRAINT crm_deals_source_vocab
      CHECK (source IS NULL OR source IN ('inbound', 'outbound', 'referral', 'partner', 'event', 'other'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_crm_deals_user_owner ON public.crm_deals (user_id, owner_user_id) WHERE owner_user_id IS NOT NULL;

-- 2. Owner rule -------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.crm_deals_owner_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Owner untouched on UPDATE: nothing to check.
  IF TG_OP = 'UPDATE' AND NEW.owner_user_id IS NOT DISTINCT FROM OLD.owner_user_id THEN
    RETURN NEW;
  END IF;

  IF NEW.owner_user_id IS NULL THEN
    -- Default to the creator, but only when the creator belongs to the account (never block a deal over this).
    IF TG_OP = 'INSERT' AND auth.uid() IS NOT NULL AND (
         auth.uid() = NEW.user_id
         OR EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.user_id = auth.uid() AND tm.account_owner_id = NEW.user_id)
       ) THEN
      NEW.owner_user_id := auth.uid();
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.owner_user_id = NEW.user_id
     OR EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.user_id = NEW.owner_user_id AND tm.account_owner_id = NEW.user_id) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'deal_owner_not_in_account' USING ERRCODE = '22023';
END;
$$;

REVOKE ALL ON FUNCTION public.crm_deals_owner_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_crm_deals_owner_guard ON public.crm_deals;
CREATE TRIGGER trg_crm_deals_owner_guard
  BEFORE INSERT OR UPDATE OF owner_user_id ON public.crm_deals
  FOR EACH ROW EXECUTE FUNCTION public.crm_deals_owner_guard();

-- 3. Staff-only forecast read ---------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.staff_sales_pipeline(p_account uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_accounts jsonb;
  v_account uuid;
  v_stages jsonb;
  v_deals jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- Candidate accounts: owned by a staff profile and holding at least one deal or stage.
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'label', a.label) ORDER BY a.label, a.id), '[]'::jsonb)
    INTO v_accounts
  FROM (
    SELECT p.id,
           coalesce(nullif(btrim(p.company_name), ''), nullif(btrim(p.full_name), ''), p.id::text) AS label
    FROM public.profiles p
    WHERE p.is_staff
      AND (EXISTS (SELECT 1 FROM public.crm_deals d WHERE d.user_id = p.id)
           OR EXISTS (SELECT 1 FROM public.crm_pipeline_stages s WHERE s.user_id = p.id))
  ) a;

  IF p_account IS NOT NULL THEN
    -- Only an account owned by staff may be read through this function.
    IF NOT public.is_vireek_staff(p_account) THEN
      RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    v_account := p_account;
  ELSE
    v_account := (v_accounts -> 0 ->> 'id')::uuid;
  END IF;

  IF v_account IS NULL THEN
    RETURN jsonb_build_object('accounts', v_accounts, 'account', v_account, 'stages', '[]'::jsonb, 'deals', '[]'::jsonb);
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'stage_key', s.stage_key, 'label', s.label, 'position', s.position,
           'win_probability_pct', s.win_probability_pct, 'forecast_category', s.forecast_category,
           'match_names', to_jsonb(s.match_names)) ORDER BY s.position, s.stage_key), '[]'::jsonb)
    INTO v_stages
  FROM public.crm_pipeline_stages s
  WHERE s.user_id = v_account;

  SELECT coalesce(jsonb_agg(x.j ORDER BY x.updated_at DESC, x.id), '[]'::jsonb)
    INTO v_deals
  FROM (
    SELECT d.id, d.updated_at,
           jsonb_build_object(
             'id', d.id, 'title', d.title, 'amount', d.amount, 'currency', d.currency, 'status', d.status,
             'stage', d.stage, 'close_date', d.close_date, 'discount_pct', d.discount_pct, 'updated_at', d.updated_at,
             'source', d.source, 'owner_user_id', d.owner_user_id,
             'owner_name', coalesce(
               (SELECT nullif(btrim(op.full_name), '') FROM public.profiles op WHERE op.id = d.owner_user_id),
               (SELECT nullif(btrim(tm.member_name), '') FROM public.team_members tm
                 WHERE tm.user_id = d.owner_user_id AND tm.account_owner_id = d.user_id LIMIT 1)
             )
           ) AS j
    FROM public.crm_deals d
    WHERE d.user_id = v_account
    ORDER BY d.updated_at DESC, d.id
    LIMIT 1001
  ) x;

  RETURN jsonb_build_object('accounts', v_accounts, 'account', v_account, 'stages', v_stages, 'deals', v_deals);
END;
$$;

REVOKE ALL ON FUNCTION public.staff_sales_pipeline(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_sales_pipeline(uuid) TO authenticated;
