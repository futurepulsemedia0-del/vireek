/*
  # Staff renewal forecast (/staff/renewals) — read-only, staff only

  What this is
  - One RPC, staff_renewal_forecast(), that returns every live Vireek subscription (Vireek's OWN
    subscription sold to customers) with its next renewal date, price, state and call usage, so
    the staff UI can bucket renewals at 120 / 90 / 60 / 30 days and flag risk. All date bucketing
    and risk rules live in src/lib/renewalForecast.ts (pure, unit-tested); this function only
    returns facts.

  Sources (verified in the repository)
  - subscription_facts (20281103000000_growth_analytics_core.sql): the LATEST event per
    stripe_subscription_id gives status, billing interval, currency, MRR and cancel_at_period_end.
  - billing_events.payload (20260915000000_dunning_management.sql): the raw Stripe subscription
    object of that same event (joined on stripe_event_id) gives current_period_end. Stripe API
    versions that moved the field onto the subscription item are handled
    (data.object.items.data[0].current_period_end).
  - profiles: company, plan, subscription_status, dunning_stage.
  - calls: calls in the last 30 days and the 30 days before (the same windows and meaning as
    staff_account_overview() in 20270504000000_staff_account_explorer.sql).

  Not sources, on purpose
  - `commitments`, `commercial_contracts`, `agreement_renewals` and `memberships` describe the
    commitments and agreements a TENANT has with the tenant's own customers. They say nothing
    about Vireek's own renewals.

  Honest limits
  - The renewal date is the one in the last subscription event Vireek received. If Stripe renewed
    since and the webhook did not deliver customer.subscription.updated, the stored date is in the
    past; the UI shows those rows as "date passed, verify in Stripe". If the payload has no
    period end the date is NULL and the UI shows "date unknown".
  - Only status active and past_due are returned. trialing (first charge, not a renewal),
    canceled, incomplete and similar states are excluded.
  - Only subscriptions that growth_apply_billing_event() could match to a profile are present.

  Security
  - SECURITY DEFINER, search_path pinned, is_vireek_staff(auth.uid()) re-checked, EXECUTE revoked
    from PUBLIC/anon and granted to authenticated (non-staff get 42501). Nothing is written
    except one audit row per minute at most in staff_audit_log (action 'explorer_list',
    metadata.view = 'renewal_forecast'), the same pattern as staff_success_overview().
  - No new table, so no new RLS policy is needed. No Stripe ids of customers are returned, only
    the subscription id staff already see elsewhere.

  Rollback: DROP FUNCTION IF EXISTS public.staff_renewal_forecast();
*/

CREATE OR REPLACE FUNCTION public.staff_renewal_forecast()
RETURNS TABLE (
  account_id uuid,
  email text,
  company_name text,
  plan text,
  subscription_status text,
  dunning_stage integer,
  account_created_at timestamptz,
  stripe_subscription_id text,
  sub_status text,
  billing_interval text,
  currency text,
  mrr_cents bigint,
  cancel_at_period_end boolean,
  current_period_end timestamptz,
  calls_30d bigint,
  calls_prev_30d bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_email text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  SELECT p.email INTO v_email FROM profiles p WHERE p.id = auth.uid();

  -- One audit row per minute at most, so refreshing the page does not flood the log.
  IF NOT EXISTS (
    SELECT 1 FROM staff_audit_log l
     WHERE l.staff_id = auth.uid()
       AND l.action = 'explorer_list'
       AND l.metadata ->> 'view' = 'renewal_forecast'
       AND l.created_at > now() - interval '1 minute'
  ) THEN
    INSERT INTO staff_audit_log (staff_id, staff_email, action, metadata)
    VALUES (auth.uid(), v_email, 'explorer_list', jsonb_build_object('view', 'renewal_forecast'));
  END IF;

  RETURN QUERY
  WITH latest AS (
    SELECT DISTINCT ON (f.stripe_subscription_id)
           f.stripe_subscription_id, f.stripe_event_id, f.user_id, f.status, f.billing_interval,
           f.currency, f.mrr_cents, f.cancel_at_period_end
      FROM subscription_facts f
     ORDER BY f.stripe_subscription_id, f.occurred_at DESC, f.id DESC
  ),
  live AS (
    SELECT l.* FROM latest l WHERE l.status IN ('active', 'past_due')
  ),
  ends AS (
    SELECT lv.stripe_subscription_id,
           COALESCE(
             CASE WHEN (e.payload #>> '{data,object,current_period_end}') ~ '^[0-9]{1,12}$'
                  THEN to_timestamp((e.payload #>> '{data,object,current_period_end}')::bigint) END,
             CASE WHEN (e.payload #>> '{data,object,items,data,0,current_period_end}') ~ '^[0-9]{1,12}$'
                  THEN to_timestamp((e.payload #>> '{data,object,items,data,0,current_period_end}')::bigint) END
           ) AS period_end
      FROM live lv
      LEFT JOIN billing_events e ON e.stripe_event_id = lv.stripe_event_id
  ),
  c AS (
    SELECT cl.user_id,
           count(*) FILTER (WHERE cl.call_datetime >= now() - interval '30 days') AS c30,
           count(*) FILTER (WHERE cl.call_datetime >= now() - interval '60 days'
                              AND cl.call_datetime < now() - interval '30 days') AS cprev
      FROM calls cl
     WHERE cl.call_datetime >= now() - interval '60 days'
       AND cl.user_id IN (SELECT lv.user_id FROM live lv)
     GROUP BY cl.user_id
  )
  SELECT p.id,
         p.email::text,
         p.company_name::text,
         p.plan::text,
         p.subscription_status::text,
         coalesce(p.dunning_stage, 0)::integer,
         p.created_at,
         lv.stripe_subscription_id,
         lv.status,
         lv.billing_interval,
         lv.currency,
         lv.mrr_cents,
         lv.cancel_at_period_end,
         en.period_end,
         coalesce(c.c30, 0)::bigint,
         coalesce(c.cprev, 0)::bigint
    FROM live lv
    JOIN profiles p ON p.id = lv.user_id
    JOIN ends en ON en.stripe_subscription_id = lv.stripe_subscription_id
    LEFT JOIN c ON c.user_id = lv.user_id
   ORDER BY en.period_end NULLS LAST, p.company_name NULLS LAST, lv.stripe_subscription_id
   LIMIT 5000;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_renewal_forecast() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_renewal_forecast() TO authenticated;

COMMENT ON FUNCTION public.staff_renewal_forecast() IS
  'Staff-only, audited. Live Vireek subscriptions with next renewal date, MRR and 30/60-day call counts. Bucketing and risk are computed in src/lib/renewalForecast.ts.';
