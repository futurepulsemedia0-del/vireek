-- Idempotent. Rollback: restore the functions/policies from 20280410000000_voice_autopilot.sql section 8,
-- drop trg_csr_qa_settings_guard, unschedule 'vireek-csr-qa-purge'. superseded_at may stay.

-- 1. Access is scoped to the CURRENT account. profiles.role defaults to 'owner', so it cannot identify the owner.
CREATE OR REPLACE FUNCTION public.can_view_csr_qa()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT coalesce(public.get_account_owner_id() = auth.uid(), false)
    OR EXISTS (
      SELECT 1 FROM public.team_members tm
      LEFT JOIN public.custom_roles cr ON cr.id = tm.custom_role_id
      WHERE tm.user_id = auth.uid()
        AND tm.account_owner_id = public.get_account_owner_id()
        AND public.team_member_is_live(tm.invite_status, tm.deactivated_at)
        AND (tm.permissions ->> 'can_view_csr_qa' = 'true' OR cr.permissions ->> 'can_view_csr_qa' = 'true'));
$$;

CREATE OR REPLACE FUNCTION public.csr_qa_is_own_visible(p_user uuid, p_agent uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.csr_qa_settings s WHERE s.user_id = p_user AND s.enabled AND s.employee_transparency)
    AND EXISTS (SELECT 1 FROM public.team_members tm
                WHERE tm.id = p_agent AND tm.user_id = auth.uid() AND tm.account_owner_id = p_user
                  AND public.team_member_is_live(tm.invite_status, tm.deactivated_at));
$$;

DROP POLICY IF EXISTS csr_qa_settings_write ON public.csr_qa_settings;
CREATE POLICY csr_qa_settings_write ON public.csr_qa_settings FOR ALL TO authenticated
  USING (user_id = auth.uid() AND public.get_account_owner_id() = auth.uid())
  WITH CHECK (user_id = auth.uid() AND public.get_account_owner_id() = auth.uid());

-- 2. Policy acknowledgement is mandatory. AFTER trigger: a BEFORE one would reject valid upserts.
UPDATE public.csr_qa_settings SET enabled = false WHERE enabled AND policy_ack_at IS NULL;

CREATE OR REPLACE FUNCTION public.csr_qa_settings_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.enabled AND NEW.policy_ack_at IS NULL THEN
    RAISE EXCEPTION 'Acknowledge the QA policy before enabling' USING ERRCODE = '23514';
  END IF;
  PERFORM public.log_audit_event(NEW.user_id, 'csr_qa.settings_saved', 'csr_qa_settings', NEW.user_id::text,
    jsonb_build_object('enabled', NEW.enabled, 'transparency', NEW.employee_transparency, 'retention_days', NEW.retention_days));
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_csr_qa_settings_guard ON public.csr_qa_settings;
CREATE TRIGGER trg_csr_qa_settings_guard AFTER INSERT OR UPDATE ON public.csr_qa_settings
  FOR EACH ROW EXECUTE FUNCTION public.csr_qa_settings_guard();

-- 3. Unconfirmed rules_v1 scores may describe the AI: hide them (not deleted).
ALTER TABLE public.csr_qa_reviews ADD COLUMN IF NOT EXISTS superseded_at timestamptz;
UPDATE public.csr_qa_reviews SET superseded_at = now()
 WHERE rubric = 'rules_v1' AND status = 'auto' AND superseded_at IS NULL;

DROP POLICY IF EXISTS csr_qa_reviews_select ON public.csr_qa_reviews;
CREATE POLICY csr_qa_reviews_select ON public.csr_qa_reviews FOR SELECT TO authenticated
  USING (superseded_at IS NULL AND user_id = public.get_account_owner_id()
         AND (public.can_view_csr_qa() OR public.csr_qa_is_own_visible(user_id, agent_id)));

-- 4. Confirmation: not your own call, idempotent, audited.
CREATE OR REPLACE FUNCTION public.csr_qa_mark_reviewed(p_review_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r public.csr_qa_reviews;
BEGIN
  IF NOT public.can_view_csr_qa() THEN RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.csr_qa_reviews
   WHERE id = p_review_id AND user_id = public.get_account_owner_id() AND superseded_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review not found' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.team_members tm WHERE tm.id = r.agent_id AND tm.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'You cannot confirm a review of your own call' USING ERRCODE = '42501';
  END IF;
  IF r.status = 'human_reviewed' THEN RETURN; END IF;
  UPDATE public.csr_qa_reviews SET status = 'human_reviewed', reviewed_by = auth.uid(), reviewed_at = now() WHERE id = r.id;
  PERFORM public.log_audit_event(r.user_id, 'csr_qa.review_confirmed', 'csr_qa_reviews', r.id::text, jsonb_build_object('rubric', r.rubric));
END $$;

-- 5. Retention actually runs.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('vireek-csr-qa-purge', '35 3 * * *', 'select public.purge_csr_qa_expired()');
  ELSE
    RAISE WARNING 'pg_cron is not installed: schedule public.purge_csr_qa_expired() daily';
  END IF;
END $$;
