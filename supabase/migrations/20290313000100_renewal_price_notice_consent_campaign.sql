/*
  Maintenance-agreement renewals, hardening pass (builds on 20271101000000_membership_renewal_workflow.sql).

  Adds ONLY what that workflow lacked:
    1. membership_renewal_cycles.price_change_notice_sent_at: proof a price-increase notice was sent; the pipeline holds
       off-session charges at a higher price without it (see _shared/membershipRenewal/priceChange.ts).
    2. membership_auto_renew_consents: append-only ledger of auto-renew consent granted / revoked, written by a trigger on
       memberships so EVERY writer (webhook, dashboard, RPC) is covered. Records the amount authorised and card at that moment.
    3. membership_renewal_outreach: log of manual campaign reminders / notes (cooldown + audit).

  No new cron: membership-lifecycle-agent already runs the pipeline daily.
  Access: RLS on, tenant SELECT via get_account_owner_id(); NO client write policies (service role / trigger only).
  Idempotent. Order: after 20271101000000 and 20290306000000. Deploy: supabase functions deploy membership-lifecycle-agent
  membership-renewal-campaign (edge code changes ship with this migration).

  Rollback: DROP TRIGGER trg_log_auto_renew_consent ON memberships; DROP FUNCTION public.log_auto_renew_consent();
  DROP TABLE membership_renewal_outreach, membership_auto_renew_consents; ALTER TABLE membership_renewal_cycles DROP COLUMN price_change_notice_sent_at;
*/

ALTER TABLE public.membership_renewal_cycles
  ADD COLUMN IF NOT EXISTS price_change_notice_sent_at timestamptz;

-- ---------------------------------------------------------------- consent ledger
CREATE TABLE IF NOT EXISTS public.membership_auto_renew_consents (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL,
  membership_id    uuid NOT NULL REFERENCES public.memberships(id) ON DELETE CASCADE,
  event            text NOT NULL CHECK (event IN ('granted', 'revoked')),
  amount_cents     integer CHECK (amount_cents IS NULL OR amount_cents >= 0),
  billing_interval text,
  card_brand       text,
  card_last4       text,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_aarc_membership ON public.membership_auto_renew_consents (membership_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_aarc_user ON public.membership_auto_renew_consents (user_id, created_at DESC);

ALTER TABLE public.membership_auto_renew_consents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS aarc_select ON public.membership_auto_renew_consents;
CREATE POLICY aarc_select ON public.membership_auto_renew_consents
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
REVOKE ALL ON public.membership_auto_renew_consents FROM anon, authenticated;
GRANT SELECT ON public.membership_auto_renew_consents TO authenticated;

CREATE OR REPLACE FUNCTION public.log_auto_renew_consent()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event text;
  v_amount integer;
  v_interval text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.auto_renew_consent_at IS NOT NULL AND NEW.auto_renew IS TRUE THEN v_event := 'granted'; END IF;
  ELSE
    IF NEW.auto_renew_consent_at IS NOT NULL AND NEW.auto_renew IS TRUE
       AND (OLD.auto_renew_consent_at IS DISTINCT FROM NEW.auto_renew_consent_at OR OLD.auto_renew IS NOT TRUE) THEN
      v_event := 'granted';
    ELSIF OLD.auto_renew IS TRUE AND NEW.auto_renew IS NOT TRUE THEN
      v_event := 'revoked';
    ELSIF OLD.auto_renew_consent_at IS NOT NULL AND NEW.auto_renew_consent_at IS NULL THEN
      v_event := 'revoked';
    END IF;
  END IF;
  IF v_event IS NULL THEN RETURN NEW; END IF;

  SELECT COALESCE(pl.renewal_price_cents, pl.price_cents), pl.billing_interval
    INTO v_amount, v_interval
  FROM public.membership_plans pl WHERE pl.id = NEW.plan_id;

  INSERT INTO public.membership_auto_renew_consents (user_id, membership_id, event, amount_cents, billing_interval, card_brand, card_last4)
  VALUES (NEW.user_id, NEW.id, v_event, v_amount, v_interval, NEW.card_brand, NEW.card_last4);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.log_auto_renew_consent() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_log_auto_renew_consent ON public.memberships;
CREATE TRIGGER trg_log_auto_renew_consent
  AFTER INSERT OR UPDATE OF auto_renew, auto_renew_consent_at ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION public.log_auto_renew_consent();

-- ---------------------------------------------------------------- campaign outreach log
CREATE TABLE IF NOT EXISTS public.membership_renewal_outreach (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL,
  cycle_id    uuid NOT NULL REFERENCES public.membership_renewal_cycles(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('reminder', 'note')),
  channels    text[] NOT NULL DEFAULT '{}',
  note        text CHECK (note IS NULL OR length(note) <= 500),
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mro_cycle ON public.membership_renewal_outreach (cycle_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mro_user ON public.membership_renewal_outreach (user_id, created_at DESC);

ALTER TABLE public.membership_renewal_outreach ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mro_select ON public.membership_renewal_outreach;
CREATE POLICY mro_select ON public.membership_renewal_outreach
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
REVOKE ALL ON public.membership_renewal_outreach FROM anon, authenticated;
GRANT SELECT ON public.membership_renewal_outreach TO authenticated;
