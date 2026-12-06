/*
  # Kiosk mode (/kiosk): shared-tablet technician check-in, today's jobs, clock in/out

  ## Why
  A shop or yard tablet is shared by the whole crew. The existing time clock is
  bound to auth.uid() (one signed-in technician per device), so it cannot serve a
  shared device. This migration adds a narrow, server-enforced path instead of
  widening any existing permission.

  ## Security model (same family as wallboards)
  - The tablet is paired ONCE with a short-lived, single-use pairing code (owner
    creates it). The server then returns a long random device token exactly once;
    only its SHA-256 hash is stored. Revoking the device kills the token and every
    session at once.
  - A technician picks their name (first name + last initial only) and enters a
    4-8 digit PIN. PINs are bcrypt-hashed (pgcrypto). Trivial PINs are refused.
  - Brute force: per-technician lockout (5 failures -> 5 min, doubling per further
    5 failures, capped at 60 min), per-device lockout, and a global pairing throttle.
    Failed attempts are RETURNED as a result (never raised) so the counter update
    is not rolled back.
  - A successful unlock yields a session token (hash stored) with an idle timeout
    and an absolute lifetime. Every call re-checks that the device is not revoked,
    the technician is still a live team member with an active employee row and a
    PIN. Deactivating someone or clearing a PIN ends their session immediately.
  - The tablet can call ONLY the kiosk_* RPCs. It has no table access. Timestamps
    come from the server clock, never from the device. Job ids are accepted only
    when the job is assigned to that technician (or crew helper/apprentice).
  - The kiosk view is PII-light: short customer names, no street addresses, no
    coordinates.
  - All hours are written through the existing _tc_apply_event(), so ordering rules,
    the one-open-shift unique index and payroll timesheet generation are unchanged.

  ## Idempotency
  kiosk_act takes a client request id. It is stored in time_event_log, so a double
  tap or a retry returns the earlier outcome. Calls for one technician are
  serialised with an advisory transaction lock.

  ## Not in this migration
  No GPS is captured on a kiosk (in_gps_error = 'kiosk_device' marks provenance).
  Offline queueing is not supported: the kiosk needs a connection.

  ## Rollback
  DROP FUNCTION for the kiosk_* / *_kiosk_* functions, then DROP TABLE kiosk_sessions,
  kiosk_pins, kiosk_throttle, kiosk_devices. time_shifts written by the kiosk are
  ordinary rows and stay.

  Idempotent. Requires: 20271009000000_tech_time_clock, 20290306000000_membership_identity_unification,
  20271011000000_dispatch_wallboard (wallboard_short_name), pgcrypto in schema extensions.
*/

-- rollback: DROP the kiosk_* and *_kiosk_* functions, then DROP TABLE kiosk_sessions, kiosk_pins, kiosk_throttle, kiosk_devices (time_shifts written by the kiosk stay; they are ordinary rows)
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- =============================================================
-- 1. Tables
-- =============================================================
CREATE TABLE IF NOT EXISTS public.kiosk_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,       -- ACCOUNT OWNER id
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  token_hash text UNIQUE,                                                       -- NULL until paired
  pairing_code_hash text UNIQUE,
  pairing_expires_at timestamptz,
  idle_lock_seconds integer NOT NULL DEFAULT 60 CHECK (idle_lock_seconds BETWEEN 15 AND 600),
  session_max_seconds integer NOT NULL DEFAULT 300 CHECK (session_max_seconds BETWEEN 60 AND 1800),
  fail_window_started_at timestamptz,
  fail_count integer NOT NULL DEFAULT 0 CHECK (fail_count >= 0),
  locked_until timestamptz,
  paired_at timestamptz,
  last_seen_at timestamptz,
  revoked_at timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (session_max_seconds >= idle_lock_seconds)
);
CREATE INDEX IF NOT EXISTS idx_kiosk_devices_user_active ON public.kiosk_devices (user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.kiosk_pins (
  team_member_id uuid PRIMARY KEY REFERENCES public.team_members(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pin_hash text NOT NULL,
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  locked_until timestamptz,
  set_by uuid DEFAULT auth.uid(),
  set_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_kiosk_pins_user ON public.kiosk_pins (user_id);

CREATE TABLE IF NOT EXISTS public.kiosk_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  device_id uuid NOT NULL REFERENCES public.kiosk_devices(id) ON DELETE CASCADE,
  team_member_id uuid NOT NULL REFERENCES public.team_members(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_kiosk_sessions_device_member ON public.kiosk_sessions (device_id, team_member_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_kiosk_sessions_expiry ON public.kiosk_sessions (expires_at);

CREATE TABLE IF NOT EXISTS public.kiosk_throttle (
  bucket text PRIMARY KEY,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0
);

-- =============================================================
-- 2. RLS: the owner can see device metadata (never hashes); everything else is RPC-only
-- =============================================================
ALTER TABLE public.kiosk_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kiosk_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kiosk_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kiosk_throttle ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.kiosk_devices, public.kiosk_pins, public.kiosk_sessions, public.kiosk_throttle FROM anon, authenticated;
GRANT SELECT (id, user_id, name, idle_lock_seconds, session_max_seconds, paired_at, last_seen_at, revoked_at, pairing_expires_at, locked_until, created_at)
  ON public.kiosk_devices TO authenticated;

DROP POLICY IF EXISTS "kiosk_devices_select_owner" ON public.kiosk_devices;
CREATE POLICY "kiosk_devices_select_owner" ON public.kiosk_devices
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND user_id = (SELECT public.get_account_owner_id()));
-- kiosk_pins / kiosk_sessions / kiosk_throttle: RLS on, no policies = no client access.

-- =============================================================
-- 3. Internal helpers (not callable by clients)
-- =============================================================
CREATE OR REPLACE FUNCTION public._kiosk_hash(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public, extensions AS $$
  SELECT encode(extensions.digest(convert_to(p, 'UTF8'), 'sha256'), 'hex');
$$;

CREATE OR REPLACE FUNCTION public._kiosk_random_token()
RETURNS text LANGUAGE sql VOLATILE SET search_path = public, extensions AS $$
  SELECT encode(extensions.gen_random_bytes(32), 'hex');
$$;

CREATE OR REPLACE FUNCTION public._kiosk_pairing_code()
RETURNS text LANGUAGE plpgsql VOLATILE SET search_path = public, extensions AS $$
DECLARE
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   -- 32 symbols, no 0/O/1/I; 256 % 32 = 0 so unbiased
  out text := '';
  i int;
BEGIN
  FOR i IN 1..8 LOOP
    out := out || substr(alphabet, 1 + (get_byte(extensions.gen_random_bytes(1), 0) % 32), 1);
  END LOOP;
  RETURN out;
END $$;

CREATE OR REPLACE FUNCTION public._kiosk_tz(p_owner uuid)
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT n.name FROM public.business_profile b
       JOIN pg_catalog.pg_timezone_names n ON n.name = b.timezone
      WHERE b.user_id = p_owner LIMIT 1),
    'UTC');
$$;

-- Fixed-window counter. Returns TRUE while the caller is still within the limit.
CREATE OR REPLACE FUNCTION public._kiosk_throttle_hit(p_bucket text, p_max integer, p_window_seconds integer)
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_attempts integer;
BEGIN
  INSERT INTO public.kiosk_throttle AS t (bucket, window_started_at, attempts)
  VALUES (p_bucket, now(), 1)
  ON CONFLICT (bucket) DO UPDATE
    SET attempts = CASE WHEN t.window_started_at < now() - make_interval(secs => p_window_seconds) THEN 1 ELSE t.attempts + 1 END,
        window_started_at = CASE WHEN t.window_started_at < now() - make_interval(secs => p_window_seconds) THEN now() ELSE t.window_started_at END
  RETURNING attempts INTO v_attempts;
  RETURN v_attempts <= p_max;
END $$;

CREATE OR REPLACE FUNCTION public._kiosk_audit(p_owner uuid, p_device public.kiosk_devices, p_action text, p_target_table text, p_target_id text, p_meta jsonb)
RETURNS void LANGUAGE sql SET search_path = public AS $$
  INSERT INTO public.audit_log (user_id, actor_id, actor_email, action, target_table, target_id, metadata)
  VALUES (p_owner, NULL, 'kiosk:' || left(p_device.name, 60), p_action, p_target_table, p_target_id,
          COALESCE(p_meta, '{}'::jsonb) || jsonb_build_object('device_id', p_device.id));
$$;

-- Weak PINs: wrong length, non-digits, all-same, ascending/descending runs.
CREATE OR REPLACE FUNCTION public._kiosk_pin_is_acceptable(p_pin text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE i int; asc_run boolean := true; desc_run boolean := true; d int; prev int;
BEGIN
  IF p_pin IS NULL OR p_pin !~ '^[0-9]{4,8}$' THEN RETURN false; END IF;
  IF p_pin ~ '^(.)\1+$' THEN RETURN false; END IF;
  FOR i IN 1..length(p_pin) LOOP
    d := substr(p_pin, i, 1)::int;
    IF i > 1 THEN
      IF d <> (prev + 1) % 10 THEN asc_run := false; END IF;
      IF d <> (prev + 9) % 10 THEN desc_run := false; END IF;
    END IF;
    prev := d;
  END LOOP;
  RETURN NOT (asc_run OR desc_run);
END $$;

CREATE OR REPLACE FUNCTION public._kiosk_manage_owner()
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public.get_account_owner_id();
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL OR auth.uid() <> v_owner THEN
    RAISE EXCEPTION 'Only the account owner can manage kiosks' USING ERRCODE = '42501';
  END IF;
  RETURN v_owner;
END $$;

-- Resolves + validates a kiosk session and slides its idle window. NULL when anything is off.
CREATE OR REPLACE FUNCTION public._kiosk_session(p_token text, p_session text)
RETURNS TABLE (device_id uuid, owner_id uuid, team_member_id uuid, employee_id uuid, person_name text, session_id uuid)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d public.kiosk_devices%ROWTYPE;
  s public.kiosk_sessions%ROWTYPE;
  v_emp uuid;
  v_name text;
BEGIN
  IF p_token IS NULL OR p_session IS NULL OR p_token !~ '^[0-9a-f]{64}$' OR p_session !~ '^[0-9a-f]{64}$' THEN RETURN; END IF;
  SELECT * INTO d FROM public.kiosk_devices WHERE token_hash = public._kiosk_hash(p_token) AND revoked_at IS NULL;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT ks.* INTO s FROM public.kiosk_sessions ks
   WHERE ks.token_hash = public._kiosk_hash(p_session) AND ks.device_id = d.id AND ks.revoked_at IS NULL FOR UPDATE;
  IF NOT FOUND OR s.expires_at <= now()
     OR s.last_activity_at < now() - make_interval(secs => d.idle_lock_seconds + 15) THEN
    IF s.id IS NOT NULL THEN UPDATE public.kiosk_sessions SET revoked_at = now() WHERE id = s.id AND revoked_at IS NULL; END IF;
    RETURN;
  END IF;

  SELECT e.id, COALESCE(NULLIF(btrim(e.full_name), ''), tm.member_name, 'Technician')
    INTO v_emp, v_name
    FROM public.team_members tm
    JOIN public.employees e ON e.team_member_id = tm.id AND e.active
    JOIN public.kiosk_pins kp ON kp.team_member_id = tm.id
   WHERE tm.id = s.team_member_id AND tm.account_owner_id = d.user_id
     AND public.team_member_is_live(tm.invite_status, tm.deactivated_at);
  IF v_emp IS NULL THEN
    UPDATE public.kiosk_sessions SET revoked_at = now() WHERE id = s.id AND revoked_at IS NULL;
    RETURN;
  END IF;

  UPDATE public.kiosk_sessions SET last_activity_at = now() WHERE id = s.id;
  RETURN QUERY SELECT d.id, d.user_id, s.team_member_id, v_emp, v_name, s.id;
END $$;

-- The state shown on the kiosk for one technician.
CREATE OR REPLACE FUNCTION public._kiosk_state(p_owner uuid, p_tm uuid, p_name text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tz text := public._kiosk_tz(p_owner);
  v_today date := (now() AT TIME ZONE public._kiosk_tz(p_owner))::date;
  v_shift public.time_shifts%ROWTYPE;
  v_break timestamptz;
  v_job uuid;
  v_jobs jsonb;
BEGIN
  SELECT * INTO v_shift FROM public.time_shifts WHERE team_member_id = p_tm AND status = 'open';
  IF FOUND THEN
    SELECT started_at INTO v_break FROM public.time_shift_breaks WHERE shift_id = v_shift.id AND ended_at IS NULL;
    SELECT job_id INTO v_job FROM public.time_shift_jobs WHERE shift_id = v_shift.id AND ended_at IS NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'id', j.id,
           'customer', public.wallboard_short_name(j.customer_name),
           'service', left(COALESCE(j.service_type, ''), 80),
           'scheduledAt', j.scheduled_datetime,
           'status', j.job_status) ORDER BY j.scheduled_datetime NULLS LAST), '[]'::jsonb)
    INTO v_jobs
    FROM (
      SELECT j.* FROM public.jobs j
       WHERE j.user_id = p_owner
         AND j.scheduled_datetime IS NOT NULL
         AND (j.scheduled_datetime AT TIME ZONE v_tz)::date = v_today
         AND (j.assigned_technician_id = p_tm
              OR EXISTS (SELECT 1 FROM public.job_technician_assignments a
                          WHERE a.job_id = j.id AND a.technician_id = p_tm AND a.crew_role IN ('helper', 'apprentice')))
       ORDER BY j.scheduled_datetime LIMIT 30
    ) j;

  RETURN jsonb_build_object(
    'person', jsonb_build_object('id', p_tm, 'name', p_name),
    'shift', CASE WHEN v_shift.id IS NULL THEN jsonb_build_object('open', false)
                  ELSE jsonb_build_object('open', true, 'clockInAt', v_shift.clock_in_at,
                                          'onBreak', v_break IS NOT NULL, 'breakStartedAt', v_break, 'currentJobId', v_job) END,
    'jobs', v_jobs,
    'serverNow', now(),
    'timezone', v_tz);
END $$;

REVOKE ALL ON FUNCTION public._kiosk_hash(text), public._kiosk_random_token(), public._kiosk_pairing_code(), public._kiosk_tz(uuid),
  public._kiosk_throttle_hit(text, integer, integer), public._kiosk_audit(uuid, public.kiosk_devices, text, text, text, jsonb),
  public._kiosk_pin_is_acceptable(text), public._kiosk_manage_owner(), public._kiosk_session(text, text),
  public._kiosk_state(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

-- =============================================================
-- 4. Owner-only management RPCs
-- =============================================================
CREATE OR REPLACE FUNCTION public.create_kiosk_device(p_name text, p_idle_lock_seconds integer DEFAULT 60, p_session_max_seconds integer DEFAULT 300)
RETURNS TABLE (device_id uuid, pairing_code text, pairing_expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_owner uuid := public._kiosk_manage_owner();
  v_code text := public._kiosk_pairing_code();
  v_exp timestamptz := now() + interval '15 minutes';
  v_id uuid;
BEGIN
  IF (SELECT count(*) FROM public.kiosk_devices d WHERE d.user_id = v_owner AND d.revoked_at IS NULL) >= 10 THEN
    RAISE EXCEPTION 'Too many active kiosks. Revoke one first.' USING ERRCODE = '54000';
  END IF;
  INSERT INTO public.kiosk_devices (user_id, name, pairing_code_hash, pairing_expires_at, idle_lock_seconds, session_max_seconds)
  VALUES (v_owner, btrim(p_name), public._kiosk_hash(v_code), v_exp, COALESCE(p_idle_lock_seconds, 60), COALESCE(p_session_max_seconds, 300))
  RETURNING id INTO v_id;
  INSERT INTO public.audit_log (user_id, actor_id, actor_email, action, target_table, target_id)
  SELECT v_owner, auth.uid(), u.email, 'kiosk_device_created', 'kiosk_devices', v_id::text FROM auth.users u WHERE u.id = auth.uid();
  RETURN QUERY SELECT v_id, v_code, v_exp;
END $$;

CREATE OR REPLACE FUNCTION public.update_kiosk_device(p_id uuid, p_name text, p_idle_lock_seconds integer, p_session_max_seconds integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public._kiosk_manage_owner();
BEGIN
  UPDATE public.kiosk_devices
     SET name = btrim(p_name), idle_lock_seconds = p_idle_lock_seconds, session_max_seconds = p_session_max_seconds
   WHERE id = p_id AND user_id = v_owner AND revoked_at IS NULL;
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION public.reissue_kiosk_pairing(p_id uuid)
RETURNS TABLE (pairing_code text, pairing_expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_owner uuid := public._kiosk_manage_owner();
  v_code text := public._kiosk_pairing_code();
  v_exp timestamptz := now() + interval '15 minutes';
BEGIN
  UPDATE public.kiosk_devices
     SET token_hash = NULL, paired_at = NULL, pairing_code_hash = public._kiosk_hash(v_code), pairing_expires_at = v_exp,
         fail_count = 0, fail_window_started_at = NULL, locked_until = NULL
   WHERE id = p_id AND user_id = v_owner AND revoked_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kiosk not found' USING ERRCODE = 'P0002'; END IF;
  UPDATE public.kiosk_sessions SET revoked_at = now() WHERE device_id = p_id AND revoked_at IS NULL;
  RETURN QUERY SELECT v_code, v_exp;
END $$;

CREATE OR REPLACE FUNCTION public.revoke_kiosk_device(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public._kiosk_manage_owner();
BEGIN
  UPDATE public.kiosk_devices
     SET revoked_at = COALESCE(revoked_at, now()), token_hash = NULL, pairing_code_hash = NULL, pairing_expires_at = NULL
   WHERE id = p_id AND user_id = v_owner;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.kiosk_sessions SET revoked_at = now() WHERE device_id = p_id AND revoked_at IS NULL;
  INSERT INTO public.audit_log (user_id, actor_id, actor_email, action, target_table, target_id)
  SELECT v_owner, auth.uid(), u.email, 'kiosk_device_revoked', 'kiosk_devices', p_id::text FROM auth.users u WHERE u.id = auth.uid();
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.list_kiosk_people()
RETURNS TABLE (team_member_id uuid, display_name text, has_employee boolean, has_pin boolean, pin_set_at timestamptz, locked_until timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public._kiosk_manage_owner();
BEGIN
  RETURN QUERY
  SELECT tm.id,
         COALESCE(NULLIF(btrim(e.full_name), ''), tm.member_name, tm.member_email),
         e.id IS NOT NULL, kp.team_member_id IS NOT NULL, kp.set_at,
         CASE WHEN kp.locked_until > now() THEN kp.locked_until END
    FROM public.team_members tm
    LEFT JOIN public.employees e ON e.team_member_id = tm.id AND e.active
    LEFT JOIN public.kiosk_pins kp ON kp.team_member_id = tm.id
   WHERE tm.account_owner_id = v_owner AND public.team_member_is_live(tm.invite_status, tm.deactivated_at)
   ORDER BY 2;
END $$;

CREATE OR REPLACE FUNCTION public.set_kiosk_pin(p_team_member_id uuid, p_pin text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_owner uuid := public._kiosk_manage_owner();
BEGIN
  IF NOT public._kiosk_pin_is_acceptable(p_pin) THEN
    RAISE EXCEPTION 'PIN must be 4-8 digits and not an obvious pattern' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.team_members tm JOIN public.employees e ON e.team_member_id = tm.id AND e.active
     WHERE tm.id = p_team_member_id AND tm.account_owner_id = v_owner AND public.team_member_is_live(tm.invite_status, tm.deactivated_at)
  ) THEN
    RAISE EXCEPTION 'Team member not found or not linked to an active payroll employee' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.kiosk_pins (team_member_id, user_id, pin_hash, failed_count, locked_until, set_by, set_at)
  VALUES (p_team_member_id, v_owner, extensions.crypt(p_pin, extensions.gen_salt('bf', 8)), 0, NULL, auth.uid(), now())
  ON CONFLICT (team_member_id) DO UPDATE
    SET pin_hash = EXCLUDED.pin_hash, failed_count = 0, locked_until = NULL, set_by = EXCLUDED.set_by, set_at = now();
  UPDATE public.kiosk_sessions SET revoked_at = now() WHERE team_member_id = p_team_member_id AND revoked_at IS NULL;
  INSERT INTO public.audit_log (user_id, actor_id, actor_email, action, target_table, target_id)
  SELECT v_owner, auth.uid(), u.email, 'kiosk_pin_set', 'team_members', p_team_member_id::text FROM auth.users u WHERE u.id = auth.uid();
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.clear_kiosk_pin(p_team_member_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid := public._kiosk_manage_owner();
BEGIN
  DELETE FROM public.kiosk_pins WHERE team_member_id = p_team_member_id AND user_id = v_owner;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.kiosk_sessions SET revoked_at = now() WHERE team_member_id = p_team_member_id AND revoked_at IS NULL;
  INSERT INTO public.audit_log (user_id, actor_id, actor_email, action, target_table, target_id)
  SELECT v_owner, auth.uid(), u.email, 'kiosk_pin_cleared', 'team_members', p_team_member_id::text FROM auth.users u WHERE u.id = auth.uid();
  RETURN true;
END $$;

-- =============================================================
-- 5. Public, token-gated RPCs (the ONLY thing the tablet can call)
-- =============================================================

-- 5a. Exchange a pairing code for the device token (shown once).
CREATE OR REPLACE FUNCTION public.kiosk_pair(p_code text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_norm text := upper(regexp_replace(COALESCE(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  d public.kiosk_devices%ROWTYPE;
  v_token text;
BEGIN
  IF NOT public._kiosk_throttle_hit('pair', 20, 600) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'throttled');
  END IF;
  IF v_norm !~ '^[A-Z2-9]{8}$' THEN RETURN jsonb_build_object('ok', false, 'code', 'invalid_code'); END IF;

  SELECT * INTO d FROM public.kiosk_devices
   WHERE pairing_code_hash = public._kiosk_hash(v_norm) AND pairing_expires_at > now() AND revoked_at IS NULL AND token_hash IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'invalid_code'); END IF;

  v_token := public._kiosk_random_token();
  UPDATE public.kiosk_devices
     SET token_hash = public._kiosk_hash(v_token), pairing_code_hash = NULL, pairing_expires_at = NULL, paired_at = now(), last_seen_at = now()
   WHERE id = d.id;
  PERFORM public._kiosk_audit(d.user_id, d, 'kiosk_device_paired', 'kiosk_devices', d.id::text, '{}'::jsonb);
  RETURN jsonb_build_object('ok', true, 'token', v_token, 'name', d.name, 'idleLockSeconds', d.idle_lock_seconds);
END $$;

-- 5b. Names the tablet may offer (first name + last initial). NULL when the token is unknown/revoked.
CREATE OR REPLACE FUNCTION public.kiosk_roster(p_token text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE d public.kiosk_devices%ROWTYPE; v_people jsonb;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  SELECT * INTO d FROM public.kiosk_devices WHERE token_hash = public._kiosk_hash(p_token) AND revoked_at IS NULL;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF d.last_seen_at IS NULL OR d.last_seen_at < now() - interval '1 minute' THEN
    UPDATE public.kiosk_devices SET last_seen_at = now() WHERE id = d.id;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', x.id, 'label', x.label) ORDER BY x.label), '[]'::jsonb) INTO v_people
    FROM (
      SELECT tm.id, public.wallboard_short_name(COALESCE(NULLIF(btrim(e.full_name), ''), tm.member_name, 'Technician')) AS label
        FROM public.kiosk_pins kp
        JOIN public.team_members tm ON tm.id = kp.team_member_id AND tm.account_owner_id = d.user_id
        JOIN public.employees e ON e.team_member_id = tm.id AND e.active
       WHERE kp.user_id = d.user_id AND public.team_member_is_live(tm.invite_status, tm.deactivated_at)
    ) x;

  RETURN jsonb_build_object('name', d.name, 'idleLockSeconds', d.idle_lock_seconds, 'people', v_people);
END $$;

-- 5c. PIN check. Failures are RETURNED (not raised) so counters persist.
CREATE OR REPLACE FUNCTION public.kiosk_unlock(p_token text, p_team_member_id uuid, p_pin text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  d public.kiosk_devices%ROWTYPE;
  kp public.kiosk_pins%ROWTYPE;
  v_emp uuid;
  v_name text;
  v_ok boolean := false;
  v_session text;
  v_fails integer;
  v_lock interval;
  v_window_fails integer;
  v_dummy text;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN RETURN jsonb_build_object('ok', false, 'code', 'invalid_device'); END IF;
  SELECT * INTO d FROM public.kiosk_devices WHERE token_hash = public._kiosk_hash(p_token) AND revoked_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'code', 'invalid_device'); END IF;
  IF d.locked_until IS NOT NULL AND d.locked_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'device_locked', 'retryAfterSeconds', ceil(extract(epoch FROM d.locked_until - now()))::int);
  END IF;

  DELETE FROM public.kiosk_sessions WHERE expires_at < now() - interval '1 day';
  DELETE FROM public.kiosk_throttle WHERE window_started_at < now() - interval '1 day';

  IF p_pin IS NULL OR p_pin !~ '^[0-9]{4,8}$' OR p_team_member_id IS NULL THEN
    v_dummy := extensions.crypt('000000', extensions.gen_salt('bf', 8));
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_credentials');
  END IF;

  SELECT kp2.* INTO kp FROM public.kiosk_pins kp2
   WHERE kp2.team_member_id = p_team_member_id AND kp2.user_id = d.user_id FOR UPDATE;
  IF FOUND THEN
    SELECT e.id, COALESCE(NULLIF(btrim(e.full_name), ''), tm.member_name, 'Technician') INTO v_emp, v_name
      FROM public.team_members tm JOIN public.employees e ON e.team_member_id = tm.id AND e.active
     WHERE tm.id = p_team_member_id AND tm.account_owner_id = d.user_id AND public.team_member_is_live(tm.invite_status, tm.deactivated_at);
  END IF;

  IF NOT FOUND OR v_emp IS NULL THEN
    v_dummy := extensions.crypt(p_pin, extensions.gen_salt('bf', 8));   -- equalise timing: unknown vs wrong PIN
  ELSIF kp.locked_until IS NOT NULL AND kp.locked_until > now() THEN
    RETURN jsonb_build_object('ok', false, 'code', 'locked', 'retryAfterSeconds', ceil(extract(epoch FROM kp.locked_until - now()))::int);
  ELSE
    v_ok := kp.pin_hash = extensions.crypt(p_pin, kp.pin_hash);
  END IF;

  IF NOT v_ok THEN
    IF kp.team_member_id IS NOT NULL AND v_emp IS NOT NULL THEN
      v_fails := kp.failed_count + 1;
      v_lock := CASE WHEN v_fails >= 5
                     THEN LEAST(interval '60 minutes', interval '5 minutes' * power(2, (v_fails / 5) - 1)::int)
                     ELSE NULL END;
      UPDATE public.kiosk_pins SET failed_count = v_fails, locked_until = CASE WHEN v_lock IS NOT NULL THEN now() + v_lock END
       WHERE team_member_id = kp.team_member_id;
    END IF;
    IF d.fail_window_started_at IS NULL OR d.fail_window_started_at < now() - interval '10 minutes' THEN
      v_window_fails := 1;
      UPDATE public.kiosk_devices SET fail_window_started_at = now(), fail_count = 1 WHERE id = d.id;
    ELSE
      v_window_fails := d.fail_count + 1;
      UPDATE public.kiosk_devices
         SET fail_count = v_window_fails, locked_until = CASE WHEN v_window_fails >= 15 THEN now() + interval '10 minutes' END
       WHERE id = d.id;
    END IF;
    PERFORM public._kiosk_audit(d.user_id, d, 'kiosk_unlock_failed', 'team_members', p_team_member_id::text,
      jsonb_build_object('locked', v_lock IS NOT NULL));
    IF v_lock IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'code', 'locked', 'retryAfterSeconds', ceil(extract(epoch FROM v_lock))::int);
    END IF;
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_credentials');
  END IF;

  UPDATE public.kiosk_pins SET failed_count = 0, locked_until = NULL WHERE team_member_id = kp.team_member_id;
  UPDATE public.kiosk_devices SET fail_count = 0, fail_window_started_at = NULL, locked_until = NULL, last_seen_at = now() WHERE id = d.id;
  UPDATE public.kiosk_sessions SET revoked_at = now() WHERE device_id = d.id AND revoked_at IS NULL;   -- one person at a time per tablet

  v_session := public._kiosk_random_token();
  INSERT INTO public.kiosk_sessions (user_id, device_id, team_member_id, token_hash, expires_at)
  VALUES (d.user_id, d.id, kp.team_member_id, public._kiosk_hash(v_session), now() + make_interval(secs => d.session_max_seconds));
  PERFORM public._kiosk_audit(d.user_id, d, 'kiosk_unlock', 'team_members', kp.team_member_id::text, '{}'::jsonb);

  RETURN jsonb_build_object('ok', true, 'session', v_session, 'idleLockSeconds', d.idle_lock_seconds,
                            'sessionMaxSeconds', d.session_max_seconds, 'state', public._kiosk_state(d.user_id, kp.team_member_id, v_name));
END $$;

-- 5d. Current state for an unlocked session. NULL = session ended (lock the screen).
CREATE OR REPLACE FUNCTION public.kiosk_state(p_token text, p_session text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE s record;
BEGIN
  SELECT * INTO s FROM public._kiosk_session(p_token, p_session);
  IF s.session_id IS NULL THEN RETURN NULL; END IF;
  RETURN public._kiosk_state(s.owner_id, s.team_member_id, s.person_name);
END $$;

-- 5e. Clock in/out, breaks, job switch. Server time only.
CREATE OR REPLACE FUNCTION public.kiosk_act(p_token text, p_session text, p_action text, p_job_id uuid, p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s record;
  d public.kiosk_devices%ROWTYPE;
  v_prev record;
  v_type text;
  v_job uuid := p_job_id;
  v_ev jsonb;
  v_outcome text := 'applied';
  v_code text;
BEGIN
  SELECT * INTO s FROM public._kiosk_session(p_token, p_session);
  IF s.session_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'code', 'session_ended'); END IF;
  IF p_request_id IS NULL OR p_action IS NULL
     OR p_action NOT IN ('clock_in', 'clock_out', 'break_start', 'break_end', 'start_job', 'clear_job') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'tc_invalid_event');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(s.team_member_id::text, 0));
  SELECT * INTO d FROM public.kiosk_devices WHERE id = s.device_id;

  SELECT outcome, code INTO v_prev FROM public.time_event_log WHERE team_member_id = s.team_member_id AND event_id = p_request_id;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', v_prev.outcome = 'applied', 'duplicate', true, 'code', v_prev.code,
                              'state', public._kiosk_state(s.owner_id, s.team_member_id, s.person_name));
  END IF;

  IF p_action = 'start_job' AND p_job_id IS NULL THEN
    v_outcome := 'rejected'; v_code := 'tc_invalid_job';
  ELSIF p_action IN ('start_job', 'clock_in') AND p_job_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM public.jobs j
           WHERE j.id = p_job_id AND j.user_id = s.owner_id
             AND (j.assigned_technician_id = s.team_member_id
                  OR EXISTS (SELECT 1 FROM public.job_technician_assignments a
                              WHERE a.job_id = j.id AND a.technician_id = s.team_member_id AND a.crew_role IN ('helper', 'apprentice')))) THEN
    v_outcome := 'rejected'; v_code := 'tc_invalid_job';
  ELSE
    IF p_action = 'clear_job' THEN v_job := NULL; END IF;
    IF p_action NOT IN ('start_job', 'clock_in', 'clear_job') THEN v_job := NULL; END IF;
    v_type := CASE p_action WHEN 'start_job' THEN 'switch_job' WHEN 'clear_job' THEN 'switch_job' ELSE p_action END;
    v_ev := jsonb_build_object('type', v_type, 'at', now(), 'job_id', v_job,
                               'work_date', (now() AT TIME ZONE public._kiosk_tz(s.owner_id))::date,
                               'gps_error', 'kiosk_device');
    IF v_type = 'clock_in' THEN v_ev := v_ev || jsonb_build_object('shift_id', gen_random_uuid()); END IF;
    BEGIN
      PERFORM public._tc_apply_event(s.team_member_id, s.employee_id, s.owner_id, v_ev);
    EXCEPTION
      WHEN serialization_failure OR deadlock_detected THEN
        RETURN jsonb_build_object('ok', false, 'code', 'tc_retry');
      WHEN OTHERS THEN
        v_outcome := 'rejected';
        v_code := CASE WHEN SQLERRM LIKE 'tc\_%' THEN SQLERRM ELSE 'tc_invalid_event' END;
    END;
  END IF;

  INSERT INTO public.time_event_log (team_member_id, event_id, outcome, code)
  VALUES (s.team_member_id, p_request_id, v_outcome, v_code) ON CONFLICT DO NOTHING;
  PERFORM public._kiosk_audit(s.owner_id, d, 'kiosk_' || p_action, 'team_members', s.team_member_id::text,
    jsonb_build_object('outcome', v_outcome, 'code', v_code, 'job_id', v_job));

  RETURN jsonb_build_object('ok', v_outcome = 'applied', 'code', v_code,
                            'state', public._kiosk_state(s.owner_id, s.team_member_id, s.person_name));
END $$;

-- 5f. Explicit lock (also called by the idle timer).
CREATE OR REPLACE FUNCTION public.kiosk_lock(p_token text, p_session text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE d_id uuid;
BEGIN
  IF p_token IS NULL OR p_session IS NULL OR p_token !~ '^[0-9a-f]{64}$' OR p_session !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
  SELECT id INTO d_id FROM public.kiosk_devices WHERE token_hash = public._kiosk_hash(p_token);
  IF d_id IS NULL THEN RETURN false; END IF;
  UPDATE public.kiosk_sessions SET revoked_at = now()
   WHERE device_id = d_id AND token_hash = public._kiosk_hash(p_session) AND revoked_at IS NULL;
  RETURN FOUND;
END $$;

-- =============================================================
-- 6. Privileges
-- =============================================================
REVOKE ALL ON FUNCTION
  public.create_kiosk_device(text, integer, integer), public.update_kiosk_device(uuid, text, integer, integer),
  public.reissue_kiosk_pairing(uuid), public.revoke_kiosk_device(uuid), public.list_kiosk_people(),
  public.set_kiosk_pin(uuid, text), public.clear_kiosk_pin(uuid),
  public.kiosk_pair(text), public.kiosk_roster(text), public.kiosk_unlock(text, uuid, text),
  public.kiosk_state(text, text), public.kiosk_act(text, text, text, uuid, uuid), public.kiosk_lock(text, text)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.create_kiosk_device(text, integer, integer), public.update_kiosk_device(uuid, text, integer, integer),
  public.reissue_kiosk_pairing(uuid), public.revoke_kiosk_device(uuid), public.list_kiosk_people(),
  public.set_kiosk_pin(uuid, text), public.clear_kiosk_pin(uuid) TO authenticated;

GRANT EXECUTE ON FUNCTION
  public.kiosk_pair(text), public.kiosk_roster(text), public.kiosk_unlock(text, uuid, text),
  public.kiosk_state(text, text), public.kiosk_act(text, text, text, uuid, uuid), public.kiosk_lock(text, text)
  TO anon, authenticated;
