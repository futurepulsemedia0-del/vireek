/*
  # Ads import: Microsoft Ads, LinkedIn Ads, TikTok Ads (READ-ONLY spend + conversion import)

  Extends 20261201000000_demand_os.sql. These three platforms only IMPORT daily spend, impressions, clicks and
  the platform-reported conversion count. They never change budgets and never receive conversions back from Vireek:
  campaigns are stored with budget_editable = false, and ads-conversions/ads-optimizer only act on google_ads/meta_ads.

  Changes (all idempotent):
    1. ad_accounts.platform and ad_campaigns.platform CHECKs also allow microsoft_ads, linkedin_ads, tiktok_ads.
    2. ad_campaign_daily.conversions numeric(14,2): conversions as REPORTED BY THE AD PLATFORM (their attribution
       model and window). NULL = the platform did not report it. Not comparable with Vireek's own attributed jobs.
    3. ad_accounts.live_verified_at timestamptz: stays NULL until an operator has confirmed a real sync against a
       real account. The UI shows "not live-verified" while it is NULL.

  Not changed: demand_os_link_leads still attributes leads to google_ads/meta_ads only, so imported spend from the
  new platforms appears in spend totals but has no lead attribution yet. TODO(owner): decide whether to extend it.

  ## Rollback
  ALTER TABLE ad_campaign_daily DROP COLUMN IF EXISTS conversions; ALTER TABLE ad_accounts DROP COLUMN IF EXISTS live_verified_at;
  DELETE FROM ad_accounts WHERE platform IN ('microsoft_ads','linkedin_ads','tiktok_ads');  -- cascades campaigns + daily
  then re-add the two CHECKs with the original three values.
*/

ALTER TABLE ad_campaign_daily ADD COLUMN IF NOT EXISTS conversions numeric(14, 2) CHECK (conversions IS NULL OR conversions >= 0);
ALTER TABLE ad_accounts ADD COLUMN IF NOT EXISTS live_verified_at timestamptz;

DO $$
DECLARE
  v_all constant text := '''google_ads'', ''meta_ads'', ''google_lsa'', ''microsoft_ads'', ''linkedin_ads'', ''tiktok_ads''';
  r record;
BEGIN
  FOR r IN
    SELECT c.conrelid::regclass AS tbl, c.conname
    FROM pg_constraint c
    WHERE c.contype = 'c'
      AND c.conrelid IN ('public.ad_accounts'::regclass, 'public.ad_campaigns'::regclass)
      AND pg_get_constraintdef(c.oid) ILIKE '%platform%google_ads%'
      AND pg_get_constraintdef(c.oid) NOT ILIKE '%tiktok_ads%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ad_accounts_platform_check_v2' AND conrelid = 'public.ad_accounts'::regclass) THEN
    EXECUTE 'ALTER TABLE ad_accounts ADD CONSTRAINT ad_accounts_platform_check_v2 CHECK (platform IN (' || v_all || '))';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ad_campaigns_platform_check_v2' AND conrelid = 'public.ad_campaigns'::regclass) THEN
    EXECUTE 'ALTER TABLE ad_campaigns ADD CONSTRAINT ad_campaigns_platform_check_v2 CHECK (platform IN (' || v_all || '))';
  END IF;
END;
$$;
-- RLS is unchanged: both tables already have select_own_* policies scoped by get_account_owner_id(), and
-- ad_account_credentials stays policy-less (service role only).
