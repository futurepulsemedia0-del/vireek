/*
  # Missed-Call Text-Back: producer coverage, per-tenant settings, atomic dedupe, stuck-step recovery

  EXTENDS the existing Call-to-Cash engine (20261005000000_call_to_cash_workflow_engine.sql). Nothing is rebuilt:
  the `call.missed` playbook, workflow_runs / workflow_run_steps, the executor and sendCompliantSms stay as they are.

  What this adds:
    1. calls_emit_text_back_event(): the existing trigger only fires for calls.status = 'missed', but the live call
       writers record unanswered calls as 'new_lead' (voice_fallback, carrier_reconcile) or is_voicemail = true.
       This second trigger emits the SAME `call.missed` ledger event for those rows. It never breaks call ingestion.
    2. text_back_settings (+ audited save_text_back_settings()): per-tenant switches (enabled, cooldown, max call age, voicemail, booking link, opt-out line,
       callback, locale, custom body). Absent row = defaults, so existing tenants keep working unchanged.
    3. text_back_dispatches: one ledger row per run (UNIQUE run_id) + text_back_claim(): atomic per-caller cooldown
       under an advisory lock, and an at-most-once guard so a crash can never double-text.
    4. workflow_recover_stuck_steps(): steps stuck in 'running' (executor crash) are recovered. Side-effecting steps
       (sms/call/webhook) are NEVER re-run: they are failed as ambiguous; wait / gate / approval steps are re-queued.
    5. text_back_stats(): SECURITY INVOKER aggregate for the dashboard (RLS decides the rows).
    6. The template-library seed for 'missed-call-text-back' now matches the code playbook (workflowPlaybooks.ts).

  Deploy order: 1) this migration  2) deploy workflow-engine-executor  3) (optional) set TEXT_BACK_GATE_MODE=shadow first.
  Rollback: supabase/rollbacks/20290404000000_missed_call_text_back.down.sql
*/

-- =============================================================
-- 1. SETTINGS
-- =============================================================

CREATE TABLE IF NOT EXISTS text_back_settings (
  user_id uuid PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  cooldown_minutes integer NOT NULL DEFAULT 60 CHECK (cooldown_minutes BETWEEN 1 AND 1440),
  max_age_minutes integer NOT NULL DEFAULT 30 CHECK (max_age_minutes BETWEEN 5 AND 1440),
  include_voicemail boolean NOT NULL DEFAULT true,
  include_booking_link boolean NOT NULL DEFAULT true,
  append_opt_out boolean NOT NULL DEFAULT true,
  callback_enabled boolean NOT NULL DEFAULT true,
  locale text NOT NULL DEFAULT 'en' CHECK (locale IN ('en','es','fr','de','ar','fa','hi','ja','zh')),
  body text CHECK (body IS NULL OR char_length(body) BETWEEN 1 AND 320),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE text_back_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_text_back_settings" ON text_back_settings;
CREATE POLICY "select_own_text_back_settings" ON text_back_settings FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());
-- No INSERT/UPDATE policies on purpose: every change goes through save_text_back_settings(), which audits it.
DROP POLICY IF EXISTS "insert_own_text_back_settings" ON text_back_settings;
DROP POLICY IF EXISTS "update_own_text_back_settings" ON text_back_settings;

CREATE OR REPLACE FUNCTION public.text_back_settings_touch()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_text_back_settings_touch ON text_back_settings;
CREATE TRIGGER trigger_text_back_settings_touch
  BEFORE UPDATE ON text_back_settings
  FOR EACH ROW EXECUTE FUNCTION public.text_back_settings_touch();

-- =============================================================
-- 2b. SAVE SETTINGS (single audited write path)
-- =============================================================

CREATE OR REPLACE FUNCTION public.save_text_back_settings(p_settings jsonb)
RETURNS text_back_settings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := public.get_account_owner_id();
  v_old text_back_settings;
  v_row text_back_settings;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'invalid_settings' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_old FROM text_back_settings WHERE user_id = v_user;

  INSERT INTO text_back_settings AS t (
    user_id, enabled, cooldown_minutes, max_age_minutes, include_voicemail,
    include_booking_link, append_opt_out, callback_enabled, locale, body
  ) VALUES (
    v_user,
    COALESCE((p_settings->>'enabled')::boolean, v_old.enabled, true),
    COALESCE((p_settings->>'cooldown_minutes')::integer, v_old.cooldown_minutes, 60),
    COALESCE((p_settings->>'max_age_minutes')::integer, v_old.max_age_minutes, 30),
    COALESCE((p_settings->>'include_voicemail')::boolean, v_old.include_voicemail, true),
    COALESCE((p_settings->>'include_booking_link')::boolean, v_old.include_booking_link, true),
    COALESCE((p_settings->>'append_opt_out')::boolean, v_old.append_opt_out, true),
    COALESCE((p_settings->>'callback_enabled')::boolean, v_old.callback_enabled, true),
    COALESCE(p_settings->>'locale', v_old.locale, 'en'),
    CASE WHEN p_settings ? 'body' THEN NULLIF(btrim(p_settings->>'body'), '') ELSE v_old.body END
  )
  ON CONFLICT (user_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    cooldown_minutes = EXCLUDED.cooldown_minutes,
    max_age_minutes = EXCLUDED.max_age_minutes,
    include_voicemail = EXCLUDED.include_voicemail,
    include_booking_link = EXCLUDED.include_booking_link,
    append_opt_out = EXCLUDED.append_opt_out,
    callback_enabled = EXCLUDED.callback_enabled,
    locale = EXCLUDED.locale,
    body = EXCLUDED.body
  RETURNING * INTO v_row;

  PERFORM public.log_audit_event(
    v_user, 'text_back.settings_updated', 'text_back_settings', v_user::text,
    jsonb_build_object(
      'keys', (SELECT COALESCE(jsonb_agg(k), '[]'::jsonb) FROM jsonb_object_keys(p_settings) k),
      'enabled', v_row.enabled
    )
  );
  RETURN v_row;
END;
$$;

-- =============================================================
-- 2. DISPATCH LEDGER (writes only through the service-role functions below)
-- =============================================================

CREATE TABLE IF NOT EXISTS text_back_dispatches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  call_id uuid REFERENCES calls(id) ON DELETE SET NULL,
  phone text NOT NULL,
  phone_norm text NOT NULL,
  status text NOT NULL DEFAULT 'claimed'
    CHECK (status IN ('claimed','sent','deferred','failed','suppressed','ambiguous')),
  reason text,
  sid text,
  attempts integer NOT NULL DEFAULT 1,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT text_back_dispatches_one_per_run UNIQUE (run_id)
);

CREATE INDEX IF NOT EXISTS idx_text_back_dispatches_cooldown
  ON text_back_dispatches (user_id, phone_norm, claimed_at DESC)
  WHERE status IN ('claimed','sent','deferred');
CREATE INDEX IF NOT EXISTS idx_text_back_dispatches_user_time
  ON text_back_dispatches (user_id, claimed_at DESC);
-- Covers the ON DELETE SET NULL foreign key (a call delete must not scan the ledger).
CREATE INDEX IF NOT EXISTS idx_text_back_dispatches_call
  ON text_back_dispatches (call_id);

ALTER TABLE text_back_dispatches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_text_back_dispatches" ON text_back_dispatches;
CREATE POLICY "select_own_text_back_dispatches" ON text_back_dispatches FOR SELECT TO authenticated
  USING (user_id = public.get_account_owner_id());

-- =============================================================
-- 3. ATOMIC CLAIM / FINISH
-- =============================================================

CREATE OR REPLACE FUNCTION public.text_back_claim(
  p_user_id uuid,
  p_run_id uuid,
  p_call_id uuid,
  p_phone text,
  p_cooldown_minutes integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_norm text := regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g');
  v_cd integer := LEAST(1440, GREATEST(1, COALESCE(p_cooldown_minutes, 60)));
  v_existing text_back_dispatches;
BEGIN
  -- The caller passes normalizePhone() output; enforce E.164 at the boundary so one number can never have two spellings.
  IF p_user_id IS NULL OR p_run_id IS NULL OR p_phone IS NULL OR p_phone !~ '^\+[1-9][0-9]{7,14}$' THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'invalid_input');
  END IF;

  -- The run must belong to the tenant it claims for (defence in depth: the caller is the service role).
  IF NOT EXISTS (SELECT 1 FROM workflow_runs WHERE id = p_run_id AND user_id = p_user_id) THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'run_not_found');
  END IF;

  -- Serialises every claim for this tenant + caller number: two overlapping cron ticks cannot both win.
  PERFORM pg_advisory_xact_lock(hashtextextended('text_back:' || p_user_id::text || ':' || v_norm, 0));

  SELECT * INTO v_existing FROM text_back_dispatches WHERE run_id = p_run_id FOR UPDATE;
  IF v_existing.id IS NOT NULL AND v_existing.status <> 'failed' THEN
    RETURN jsonb_build_object(
      'claimed', false,
      'reason', CASE WHEN v_existing.status = 'claimed' THEN 'in_flight' ELSE 'already_' || v_existing.status END
    );
  END IF;

  IF EXISTS (
    SELECT 1 FROM text_back_dispatches d
    WHERE d.user_id = p_user_id
      AND d.phone_norm = v_norm
      AND d.run_id <> p_run_id
      AND d.status IN ('claimed','sent','deferred')
      AND d.claimed_at > now() - make_interval(mins => v_cd)
  ) THEN
    RETURN jsonb_build_object('claimed', false, 'reason', 'cooldown');
  END IF;

  IF v_existing.id IS NOT NULL THEN
    UPDATE text_back_dispatches
       SET status = 'claimed', claimed_at = now(), finished_at = NULL, reason = NULL, sid = NULL,
           attempts = attempts + 1
     WHERE id = v_existing.id;
  ELSE
    INSERT INTO text_back_dispatches (user_id, run_id, call_id, phone, phone_norm)
    VALUES (p_user_id, p_run_id, p_call_id, p_phone, v_norm);
  END IF;

  RETURN jsonb_build_object('claimed', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.text_back_finish(
  p_run_id uuid,
  p_status text,
  p_sid text DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_status NOT IN ('sent','deferred','failed','suppressed') THEN
    RAISE EXCEPTION 'text_back_finish: invalid status %', p_status;
  END IF;
  UPDATE text_back_dispatches
     SET status = p_status, sid = p_sid, reason = left(p_reason, 300), finished_at = now()
   WHERE run_id = p_run_id AND status = 'claimed';
END;
$$;

-- =============================================================
-- 4. STUCK-STEP RECOVERY (cross-workflow; at-most-once for anything that talks to a customer)
-- =============================================================

CREATE OR REPLACE FUNCTION public.workflow_recover_stuck_steps(
  p_stale_minutes integer DEFAULT 15,
  p_limit integer DEFAULT 100
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_count integer := 0;
  v_stale integer := LEAST(1440, GREATEST(5, COALESCE(p_stale_minutes, 15)));
BEGIN
  FOR r IN
    SELECT s.id, s.run_id, s.step_number, s.step_type, s.on_failure
    FROM workflow_run_steps s
    WHERE s.status = 'running'
      AND s.started_at < now() - make_interval(mins => v_stale)
    ORDER BY s.started_at
    LIMIT LEAST(500, GREATEST(1, COALESCE(p_limit, 100)))
    FOR UPDATE OF s SKIP LOCKED
  LOOP
    IF r.step_type IN ('wait', 'condition_gate', 'human_approval') THEN
      -- Pure / idempotent steps: safe to run again.
      UPDATE workflow_run_steps
         SET status = 'pending', scheduled_at = now(), error = 'recovered_stale_running'
       WHERE id = r.id AND status = 'running';
    ELSE
      -- sms / call / webhook may already have reached the provider: never re-run, fail as ambiguous.
      UPDATE workflow_run_steps
         SET status = 'failed', completed_at = now(), error = 'stuck_running_ambiguous'
       WHERE id = r.id AND status = 'running';

      UPDATE text_back_dispatches
         SET status = 'ambiguous', reason = 'stuck_running', finished_at = now()
       WHERE run_id = r.run_id AND status = 'claimed';

      IF r.on_failure = 'stop' THEN
        UPDATE workflow_runs
           SET status = 'failed', stop_reason = 'step_' || r.step_number || '_ambiguous', completed_at = now()
         WHERE id = r.run_id AND status IN ('active', 'waiting_approval');
      ELSE
        PERFORM public.workflow_advance_run(r.run_id, r.step_number, 'active');
      END IF;
    END IF;
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;

-- =============================================================
-- 5. PRODUCER: unanswered calls that are not stored as status = 'missed'
-- =============================================================

CREATE OR REPLACE FUNCTION public.calls_emit_text_back_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    PERFORM public.append_activity_event(
      p_aggregate_type := 'call',
      p_aggregate_id := NEW.id,
      p_event_type := 'call.missed',
      p_event_data := to_jsonb(NEW),
      p_actor_type := 'system',
      p_user_id := NEW.user_id
    );
  EXCEPTION WHEN OTHERS THEN
    -- Call ingestion must never fail because an automation could not be enrolled.
    RAISE WARNING 'calls_emit_text_back_event failed for call %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$$;

-- status = 'missed' rows are already covered by trigger_log_call_missed (20261005000000); this trigger is additive and
-- excludes them so a call can never emit two call.missed events.
DROP TRIGGER IF EXISTS trigger_log_call_missed_unanswered ON calls;
CREATE TRIGGER trigger_log_call_missed_unanswered
  AFTER INSERT ON calls
  FOR EACH ROW
  WHEN (
    NEW.caller_phone IS NOT NULL
    AND NEW.status IS DISTINCT FROM 'missed'
    AND NEW.status IS DISTINCT FROM 'spam'
    AND (NEW.is_voicemail OR NEW.source_channel IN ('voice_fallback', 'carrier_reconcile'))
  )
  EXECUTE FUNCTION public.calls_emit_text_back_event();

-- =============================================================
-- 6. STATS (permission-aware: SECURITY INVOKER, RLS filters to the caller's account)
-- =============================================================

CREATE OR REPLACE FUNCTION public.text_back_stats(p_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT COALESCE(jsonb_object_agg(t.status, t.n), '{}'::jsonb)
  FROM (
    SELECT status, count(*)::integer AS n
    FROM text_back_dispatches
    WHERE claimed_at >= now() - make_interval(days => LEAST(365, GREATEST(1, COALESCE(p_days, 30))))
    GROUP BY status
  ) t;
$$;

-- =============================================================
-- 7. TEMPLATE LIBRARY: one source of truth with workflowPlaybooks.ts
-- =============================================================

DO $$
BEGIN
  IF to_regclass('public.template_library_items') IS NOT NULL THEN
    UPDATE template_library_items
       SET definition = jsonb_build_object(
         'trigger_event', 'call.missed',
         'trigger_conditions', '{}'::jsonb,
         'steps', jsonb_build_array(
           jsonb_build_object('step_number', 1, 'type', 'sms', 'delay_minutes', 0, 'on_failure', 'stop',
             'config', jsonb_build_object(
               'body', 'Hi, sorry we missed your call at {{business_name}}! Reply here or call us back and we''ll get you taken care of right away.',
               'include_booking_link', true)),
           jsonb_build_object('step_number', 2, 'type', 'wait', 'delay_minutes', 10, 'on_failure', 'continue', 'config', '{}'::jsonb),
           jsonb_build_object('step_number', 3, 'type', 'call', 'delay_minutes', 0, 'on_failure', 'continue',
             'config', jsonb_build_object('call_context', 'missed_call_callback'))
         )
       )
     WHERE slug = 'missed-call-text-back';
  END IF;
END
$$;

-- =============================================================
-- 8. GRANTS
-- =============================================================

REVOKE ALL ON FUNCTION public.text_back_claim(uuid, uuid, uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.text_back_claim(uuid, uuid, uuid, text, integer) TO service_role;

REVOKE ALL ON FUNCTION public.text_back_finish(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.text_back_finish(uuid, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.workflow_recover_stuck_steps(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.workflow_recover_stuck_steps(integer, integer) TO service_role;

REVOKE ALL ON FUNCTION public.calls_emit_text_back_event() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.save_text_back_settings(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_text_back_settings(jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.text_back_stats(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.text_back_stats(integer) TO authenticated;
