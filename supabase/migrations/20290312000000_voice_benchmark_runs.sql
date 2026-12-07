/*
  # Public Voice Benchmark — stored, measured runs (item 125)

  ## Why
  The /benchmarks/voice page must show only numbers that were MEASURED by the reproducible harness
  (scripts/voice-benchmark/run.mjs) on a labeled dataset, together with the method, dataset version and date.
  This migration adds the storage and the only read path the public page uses.

  ## What this adds
  1. voice_benchmark_metrics_ok(jsonb)  validator: all five metric families present, shapes and ranges correct, and a
                                         metric with n = 0 can NEVER carry a value ("no numbers unless measured").
  2. voice_benchmark_runs               one row per measured run: dataset version + sha256, results sha256, harness
                                         version, git commit, latency basis, metrics, frozen method text. Optional link to
                                         an Open Voice Benchmark run (ovb_runs) so the two public pages cross-reference.
                                         draft -> published -> retracted. Published rows are immutable except for retraction;
                                         only datasets of kind 'labeled' can be published (CHECK + RPC).
  3. voice_benchmark_record_run / _publish_run / _retract_run   admin RPCs (Vireek staff or service role).
  4. voice_benchmark_public_runs()      the single anonymous read path. Returns published runs in full and retracted
                                         runs without metrics, newest first.

  ## Safety
  Idempotent (IF NOT EXISTS / OR REPLACE / DROP POLICY IF EXISTS). No existing object is altered. RLS on; clients have no
  INSERT/UPDATE/DELETE; staff can SELECT. record_run is idempotent on (agent, version, dataset hash, results hash).

  ## Requires
  ovb_runs (20271120000000_open_voice_benchmark.sql), is_vireek_staff(uuid), auth.role().

  ## Rollback
  DROP FUNCTION IF EXISTS public.voice_benchmark_public_runs();
  DROP FUNCTION IF EXISTS public.voice_benchmark_retract_run(uuid, text);
  DROP FUNCTION IF EXISTS public.voice_benchmark_publish_run(uuid);
  DROP FUNCTION IF EXISTS public.voice_benchmark_record_run(jsonb);
  DROP TABLE IF EXISTS public.voice_benchmark_runs;
  DROP FUNCTION IF EXISTS public.voice_benchmark_runs_guard();
  DROP FUNCTION IF EXISTS public.voice_benchmark_assert_admin();
  DROP FUNCTION IF EXISTS public.voice_benchmark_metrics_ok(jsonb);
*/

-- 1) validator ---------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.voice_benchmark_metrics_ok(m jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  keys text[] := ARRAY['answer_accuracy', 'booking_success', 'price_accuracy', 'wer', 'latency_ms'];
  k text;
  v jsonb;
  n numeric;
  mx numeric;
BEGIN
  IF m IS NULL OR jsonb_typeof(m) <> 'object' THEN
    RETURN false;
  END IF;
  FOR k IN SELECT jsonb_object_keys(m) LOOP
    IF NOT (k = ANY (keys)) THEN
      RETURN false;
    END IF;
  END LOOP;
  FOREACH k IN ARRAY keys LOOP
    v := m -> k;
    IF v IS NULL OR jsonb_typeof(v) <> 'object' THEN
      RETURN false;
    END IF;
    IF coalesce(jsonb_typeof(v -> 'n'), 'null') <> 'number' THEN
      RETURN false;
    END IF;
    n := (v ->> 'n')::numeric;
    IF n < 0 OR n <> trunc(n) THEN
      RETURN false;
    END IF;
    IF k = 'latency_ms' THEN
      IF n = 0 THEN
        IF coalesce(jsonb_typeof(v -> 'p50_ms'), 'null') <> 'null' OR coalesce(jsonb_typeof(v -> 'p95_ms'), 'null') <> 'null' THEN
          RETURN false;
        END IF;
      ELSE
        IF coalesce(jsonb_typeof(v -> 'p50_ms'), 'null') <> 'number' OR coalesce(jsonb_typeof(v -> 'p95_ms'), 'null') <> 'number' THEN
          RETURN false;
        END IF;
        IF (v ->> 'p50_ms')::numeric < 0 OR (v ->> 'p95_ms')::numeric < (v ->> 'p50_ms')::numeric THEN
          RETURN false;
        END IF;
      END IF;
    ELSE
      mx := CASE WHEN k = 'wer' THEN 10 ELSE 1 END;
      IF n = 0 THEN
        IF coalesce(jsonb_typeof(v -> 'value'), 'null') <> 'null' THEN
          RETURN false;
        END IF;
      ELSE
        IF coalesce(jsonb_typeof(v -> 'value'), 'null') <> 'number' THEN
          RETURN false;
        END IF;
        IF (v ->> 'value')::numeric < 0 OR (v ->> 'value')::numeric > mx THEN
          RETURN false;
        END IF;
      END IF;
    END IF;
  END LOOP;
  RETURN true;
EXCEPTION WHEN others THEN
  RETURN false;
END;
$$;

-- 2) table -------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.voice_benchmark_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_slug text NOT NULL DEFAULT 'vireek' CHECK (agent_slug ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  agent_version text NOT NULL CHECK (char_length(agent_version) BETWEEN 1 AND 80),
  ovb_run_id uuid REFERENCES public.ovb_runs(id) ON DELETE RESTRICT,
  dataset_version text NOT NULL CHECK (char_length(dataset_version) BETWEEN 1 AND 80),
  dataset_kind text NOT NULL CHECK (dataset_kind IN ('labeled', 'synthetic_smoke')),
  dataset_sha256 text NOT NULL CHECK (dataset_sha256 ~ '^[0-9a-f]{64}$'),
  dataset_size jsonb NOT NULL CHECK (jsonb_typeof(dataset_size) = 'object'),
  results_sha256 text NOT NULL CHECK (results_sha256 ~ '^[0-9a-f]{64}$'),
  harness_version text NOT NULL CHECK (char_length(harness_version) BETWEEN 1 AND 40),
  git_commit text CHECK (git_commit IS NULL OR git_commit ~ '^[0-9a-f]{7,40}$'),
  latency_basis text NOT NULL CHECK (latency_basis IN ('api_text', 'phone_e2e', 'vendor_reported')),
  measured_at timestamptz NOT NULL,
  metrics jsonb NOT NULL CHECK (public.voice_benchmark_metrics_ok(metrics)),
  method jsonb NOT NULL CHECK (jsonb_typeof(method) = 'object'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'retracted')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  retracted_at timestamptz,
  retraction_reason text CHECK (retraction_reason IS NULL OR char_length(retraction_reason) BETWEEN 1 AND 1000),
  CONSTRAINT voice_benchmark_runs_published_is_labeled CHECK (status = 'draft' OR dataset_kind = 'labeled'),
  CONSTRAINT voice_benchmark_runs_status_dates CHECK (
    (status = 'draft' AND published_at IS NULL AND retracted_at IS NULL)
    OR (status = 'published' AND published_at IS NOT NULL AND retracted_at IS NULL)
    OR (status = 'retracted' AND published_at IS NOT NULL AND retracted_at IS NOT NULL AND retraction_reason IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_voice_benchmark_runs_inputs
  ON public.voice_benchmark_runs (agent_slug, agent_version, dataset_sha256, results_sha256);
CREATE INDEX IF NOT EXISTS idx_voice_benchmark_runs_public
  ON public.voice_benchmark_runs (measured_at DESC) WHERE status IN ('published', 'retracted');

CREATE OR REPLACE FUNCTION public.voice_benchmark_runs_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'VBR_IMMUTABLE: published or retracted runs cannot be deleted';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'retracted' THEN
    RAISE EXCEPTION 'VBR_IMMUTABLE: retracted runs are final';
  END IF;
  IF OLD.status = 'draft' AND NEW.status = 'retracted' THEN
    RAISE EXCEPTION 'VBR_INVALID_TRANSITION: a draft must be published before it can be retracted';
  END IF;
  IF OLD.status = 'published' THEN
    IF NEW.status <> 'retracted' THEN
      RAISE EXCEPTION 'VBR_IMMUTABLE: a published run can only be retracted';
    END IF;
    IF (to_jsonb(NEW) - 'status' - 'retracted_at' - 'retraction_reason')
       IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'retracted_at' - 'retraction_reason') THEN
      RAISE EXCEPTION 'VBR_IMMUTABLE: only status, retracted_at and retraction_reason may change on retraction';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_voice_benchmark_runs_guard ON public.voice_benchmark_runs;
CREATE TRIGGER trg_voice_benchmark_runs_guard
  BEFORE UPDATE OR DELETE ON public.voice_benchmark_runs
  FOR EACH ROW EXECUTE FUNCTION public.voice_benchmark_runs_guard();

-- 3) RLS ---------------------------------------------------------------------------------------------------------
ALTER TABLE public.voice_benchmark_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.voice_benchmark_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.voice_benchmark_runs TO authenticated;
GRANT ALL ON public.voice_benchmark_runs TO service_role;
DROP POLICY IF EXISTS "voice_benchmark_runs_staff_read" ON public.voice_benchmark_runs;
CREATE POLICY "voice_benchmark_runs_staff_read" ON public.voice_benchmark_runs
  FOR SELECT TO authenticated USING (public.is_vireek_staff(auth.uid()));
-- No INSERT/UPDATE/DELETE policy: every write goes through the SECURITY DEFINER RPCs below.

-- 4) admin RPCs --------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.voice_benchmark_assert_admin()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF coalesce(auth.role(), '') = 'service_role' THEN
    RETURN;
  END IF;
  IF auth.uid() IS NOT NULL AND public.is_vireek_staff(auth.uid()) THEN
    RETURN;
  END IF;
  RAISE EXCEPTION 'FORBIDDEN: Vireek staff only' USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION public.voice_benchmark_assert_admin() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.voice_benchmark_record_run(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_slug text := coalesce(p ->> 'agent_slug', 'vireek');
BEGIN
  PERFORM public.voice_benchmark_assert_admin();
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_INPUT: payload must be a JSON object';
  END IF;
  INSERT INTO public.voice_benchmark_runs (
    agent_slug, agent_version, ovb_run_id, dataset_version, dataset_kind, dataset_sha256, dataset_size,
    results_sha256, harness_version, git_commit, latency_basis, measured_at, metrics, method, created_by
  ) VALUES (
    v_slug, p ->> 'agent_version', NULLIF(p ->> 'ovb_run_id', '')::uuid, p ->> 'dataset_version', p ->> 'dataset_kind',
    p ->> 'dataset_sha256', p -> 'dataset_size', p ->> 'results_sha256', p ->> 'harness_version',
    NULLIF(p ->> 'git_commit', ''), p ->> 'latency_basis', (p ->> 'measured_at')::timestamptz, p -> 'metrics', p -> 'method', auth.uid()
  )
  ON CONFLICT (agent_slug, agent_version, dataset_sha256, results_sha256) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT r.id INTO v_id FROM public.voice_benchmark_runs r
    WHERE r.agent_slug = v_slug AND r.agent_version = p ->> 'agent_version'
      AND r.dataset_sha256 = p ->> 'dataset_sha256' AND r.results_sha256 = p ->> 'results_sha256';
  END IF;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.voice_benchmark_publish_run(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.voice_benchmark_runs%ROWTYPE;
  v_measured boolean;
BEGIN
  PERFORM public.voice_benchmark_assert_admin();
  SELECT * INTO r FROM public.voice_benchmark_runs WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: run does not exist';
  END IF;
  IF r.status = 'published' THEN
    RETURN;
  END IF;
  IF r.status <> 'draft' THEN
    RAISE EXCEPTION 'INVALID_STATE: only a draft can be published';
  END IF;
  IF r.dataset_kind <> 'labeled' THEN
    RAISE EXCEPTION 'NOT_PUBLISHABLE: only runs on a labeled dataset can be published';
  END IF;
  SELECT bool_or((r.metrics -> k ->> 'n')::numeric > 0)
  INTO v_measured
  FROM unnest(ARRAY['answer_accuracy', 'booking_success', 'price_accuracy', 'wer', 'latency_ms']) AS k;
  IF NOT coalesce(v_measured, false) THEN
    RAISE EXCEPTION 'NOT_PUBLISHABLE: nothing was measured in this run';
  END IF;
  UPDATE public.voice_benchmark_runs SET status = 'published', published_at = now() WHERE id = p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.voice_benchmark_retract_run(p_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  PERFORM public.voice_benchmark_assert_admin();
  IF p_reason IS NULL OR char_length(btrim(p_reason)) = 0 THEN
    RAISE EXCEPTION 'INVALID_INPUT: a retraction reason is required';
  END IF;
  SELECT status INTO v_status FROM public.voice_benchmark_runs WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: run does not exist';
  END IF;
  IF v_status = 'retracted' THEN
    RETURN;
  END IF;
  IF v_status <> 'published' THEN
    RAISE EXCEPTION 'INVALID_STATE: only a published run can be retracted';
  END IF;
  UPDATE public.voice_benchmark_runs
  SET status = 'retracted', retracted_at = now(), retraction_reason = left(btrim(p_reason), 1000)
  WHERE id = p_id;
END;
$$;

-- 5) public read path --------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.voice_benchmark_public_runs()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(row_json ORDER BY measured_at DESC), '[]'::jsonb)
  FROM (
    SELECT r.measured_at,
      CASE WHEN r.status = 'published' THEN
        jsonb_build_object(
          'id', r.id, 'status', r.status, 'agent_slug', r.agent_slug, 'agent_version', r.agent_version,
          'dataset_version', r.dataset_version, 'dataset_sha256', r.dataset_sha256, 'dataset_size', r.dataset_size,
          'results_sha256', r.results_sha256, 'harness_version', r.harness_version, 'git_commit', r.git_commit,
          'latency_basis', r.latency_basis, 'measured_at', r.measured_at, 'published_at', r.published_at,
          'metrics', r.metrics, 'method', r.method,
          'ovb_run_id', (SELECT o.id FROM public.ovb_runs o WHERE o.id = r.ovb_run_id AND o.visibility = 'public')
        )
      ELSE
        jsonb_build_object(
          'id', r.id, 'status', r.status, 'agent_slug', r.agent_slug, 'agent_version', r.agent_version,
          'dataset_version', r.dataset_version, 'measured_at', r.measured_at, 'published_at', r.published_at,
          'retracted_at', r.retracted_at, 'retraction_reason', r.retraction_reason
        )
      END AS row_json
    FROM public.voice_benchmark_runs r
    WHERE r.status IN ('published', 'retracted')
    ORDER BY r.measured_at DESC
    LIMIT 100
  ) s;
$$;

-- 6) grants ------------------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.voice_benchmark_record_run(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.voice_benchmark_publish_run(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.voice_benchmark_retract_run(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.voice_benchmark_record_run(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.voice_benchmark_publish_run(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.voice_benchmark_retract_run(uuid, text) TO authenticated, service_role;
-- (the three admin RPCs re-check staff / service role inside; authenticated is granted only so staff browsers can call them)
REVOKE ALL ON FUNCTION public.voice_benchmark_public_runs() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.voice_benchmark_public_runs() TO anon, authenticated, service_role;
