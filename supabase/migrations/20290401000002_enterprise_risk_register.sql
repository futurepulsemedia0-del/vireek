-- Enterprise risk register (staff only): strategic, financial, legal, vendor, people and reputational risks, each with an
-- owner, likelihood (1-5), impact (1-5), score, mitigation and next review date, plus overdue-review alerts.
--
-- Separate from the operational register docs/compliance/risk-register.json (file-based, different categories,
-- scoring marked PROPOSED there). This table starts EMPTY: nothing is seeded. Vireek's real risks are for staff to enter.
--
-- GLOBAL Vireek-level record, not tenant data. Access is Vireek staff only via public.is_vireek_staff().
--
-- TODO(owner): approve the scoring method (score = likelihood x impact, both 1-5, is what was asked for), the review
--   interval to use after a review (the page pre-fills 90 days, from the quarterly cadence in docs/compliance/SOC2_READINESS.md,
--   but nothing in the database forces it) and whether score bands (low/medium/high) should exist. None are invented here.
--
-- Idempotent: safe to run twice. Rollback: see the comment at the bottom.

-- ---------------------------------------------------------------------------
-- 1. Register
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.enterprise_risks (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title            text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 200),
  description      text CHECK (description IS NULL OR char_length(description) BETWEEN 1 AND 2000),
  category         text NOT NULL CHECK (category IN ('strategic', 'financial', 'legal', 'vendor', 'people', 'reputational')),
  owner            text NOT NULL CHECK (char_length(btrim(owner)) BETWEEN 1 AND 120),
  likelihood       smallint NOT NULL CHECK (likelihood BETWEEN 1 AND 5),
  impact           smallint NOT NULL CHECK (impact BETWEEN 1 AND 5),
  -- Stored by the database so it can never disagree with likelihood and impact.
  score            integer GENERATED ALWAYS AS (likelihood * impact) STORED,
  mitigation       text CHECK (mitigation IS NULL OR char_length(mitigation) BETWEEN 1 AND 3000),
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'mitigating', 'accepted', 'closed')),
  next_review_date date NOT NULL,
  last_reviewed_on date,
  created_by       uuid,
  updated_by       uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  -- A risk that is being mitigated, or consciously accepted, needs the mitigation / rationale written down.
  CONSTRAINT enterprise_risks_active_needs_mitigation CHECK (status NOT IN ('mitigating', 'accepted') OR mitigation IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS enterprise_risks_review_idx
  ON public.enterprise_risks (next_review_date)
  WHERE status <> 'closed';

CREATE INDEX IF NOT EXISTS enterprise_risks_category_idx
  ON public.enterprise_risks (category);

COMMENT ON TABLE public.enterprise_risks IS
  'Staff-only enterprise risk register. score = likelihood x impact (generated). Starts empty; nothing is seeded.';

CREATE OR REPLACE FUNCTION public.enterprise_risks_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.title       := btrim(NEW.title);
  NEW.owner       := btrim(NEW.owner);
  NEW.description := NULLIF(btrim(NEW.description), '');
  NEW.mitigation  := NULLIF(btrim(NEW.mitigation), '');
  NEW.updated_at  := now();
  NEW.updated_by  := auth.uid();
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := auth.uid();
  ELSE
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enterprise_risks_guard ON public.enterprise_risks;
CREATE TRIGGER enterprise_risks_guard
  BEFORE INSERT OR UPDATE ON public.enterprise_risks
  FOR EACH ROW EXECUTE FUNCTION public.enterprise_risks_guard();

-- ---------------------------------------------------------------------------
-- 2. RLS: staff only. No anonymous access, and no DELETE grant (set status = 'closed' instead).
-- ---------------------------------------------------------------------------
ALTER TABLE public.enterprise_risks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "staff_manage_enterprise_risks" ON public.enterprise_risks;
CREATE POLICY "staff_manage_enterprise_risks" ON public.enterprise_risks
  FOR ALL TO authenticated
  USING (public.is_vireek_staff(auth.uid()))
  WITH CHECK (public.is_vireek_staff(auth.uid()));

REVOKE ALL ON public.enterprise_risks FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.enterprise_risks TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Mark a risk reviewed. "Today" comes from the server (UTC), never from the client clock.
--    p_next_review must be after today. Works on any status; closed risks are simply never flagged overdue.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enterprise_risk_mark_reviewed(p_id uuid, p_next_review date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_vireek_staff(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_next_review IS NULL OR p_next_review <= v_today THEN
    RAISE EXCEPTION 'next_review_must_be_in_the_future' USING ERRCODE = '22023';
  END IF;

  UPDATE public.enterprise_risks
     SET last_reviewed_on = v_today,
         next_review_date = p_next_review
   WHERE id = p_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'risk_not_found' USING ERRCODE = 'P0002';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.enterprise_risk_mark_reviewed(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enterprise_risk_mark_reviewed(uuid, date) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Overdue-review alerts. A review is overdue when today (UTC) is AFTER next_review_date and the risk is not closed
--    (due today is not overdue yet; same rule as src/lib/enterpriseRisks.ts). One alert per (risk, due date): marking the
--    risk reviewed and missing the next date alerts again; an unchanged overdue risk is not re-announced every day.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.enterprise_risk_alerts (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  risk_id       uuid NOT NULL REFERENCES public.enterprise_risks (id) ON DELETE CASCADE,
  review_due_on date NOT NULL,
  days_overdue  integer NOT NULL CHECK (days_overdue >= 1),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (risk_id, review_due_on)
);
ALTER TABLE public.enterprise_risk_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.enterprise_risk_alerts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enterprise_risks_check_overdue(p_today date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := COALESCE(p_today, (now() AT TIME ZONE 'UTC')::date);
  r record;
  v_rows bigint;
  v_alerts integer := 0;
BEGIN
  FOR r IN
    SELECT k.id, k.title, k.category, k.owner, k.score, k.next_review_date,
           (v_today - k.next_review_date) AS days_overdue
    FROM public.enterprise_risks k
    WHERE k.status <> 'closed'
      AND k.next_review_date < v_today
  LOOP
    INSERT INTO public.enterprise_risk_alerts (risk_id, review_due_on, days_overdue)
    VALUES (r.id, r.next_review_date, r.days_overdue)
    ON CONFLICT (risk_id, review_due_on) DO NOTHING;
    GET DIAGNOSTICS v_rows = ROW_COUNT;

    IF v_rows > 0 THEN
      INSERT INTO public.notifications (user_id, type, title, message, action_url)
      SELECT pr.id, 'system',
             'Risk review overdue',
             format('"%s" (%s, score %s, owner %s) was due for review on %s, %s %s ago.',
                    r.title, r.category, r.score, r.owner, to_char(r.next_review_date, 'YYYY-MM-DD'),
                    r.days_overdue, CASE WHEN r.days_overdue = 1 THEN 'day' ELSE 'days' END),
             '/staff/enterprise-risks'
      FROM public.profiles pr
      WHERE pr.is_staff;
      v_alerts := v_alerts + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('alerts', v_alerts, 'as_of', v_today);
END;
$$;
REVOKE ALL ON FUNCTION public.enterprise_risks_check_overdue(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enterprise_risks_check_overdue(date) TO service_role;

/*
  OPTIONAL (run separately after the migration): daily overdue check. Pure SQL, no HTTP needed.
    select cron.schedule('enterprise-risk-overdue', '30 6 * * *', $cron$ select public.enterprise_risks_check_overdue(); $cron$);
  Unschedule: select cron.unschedule('enterprise-risk-overdue');

  ROLLBACK (manual, in this order; this deletes the register data):
    DROP FUNCTION IF EXISTS public.enterprise_risks_check_overdue(date);
    DROP TABLE    IF EXISTS public.enterprise_risk_alerts;
    DROP FUNCTION IF EXISTS public.enterprise_risk_mark_reviewed(uuid, date);
    DROP TABLE    IF EXISTS public.enterprise_risks;
    DROP FUNCTION IF EXISTS public.enterprise_risks_guard();
*/
