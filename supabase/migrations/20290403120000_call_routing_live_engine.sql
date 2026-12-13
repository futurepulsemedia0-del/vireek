/*
# Call routing: live engine (language / intent routing at transfer time)

## Why
call_routing_configs.published was written by the dashboard but nothing read it: no edge function applied it, so
"route the Spanish caller to the Spanish-speaking technician" only worked inside escalate-emergency (exact-string
match, emergency only). This migration adds the switch and the audit trail the live transfer path needs.

## What this does (purely additive)
- call_routing_configs.live_mode: 'off' (default, today's behaviour) | 'shadow' (decide + log, do not apply)
  | 'enforce' (apply). Existing rows become 'off'. Rollback = set 'off'; no deploy needed.
- call_routing_decisions: append-only audit of every live decision. One row per (account, vapi call).
  Contains NO phone numbers and NO model free text: only ids, kinds, and a canonical language key.
- calls.routing_language_hint / routing_department_hint: what the voice agent reported for this call
  (written by the service role from request_human_transfer args; capped and validated).

## Security
- call_routing_decisions: RLS on. SELECT for the account's managers (same gate as the builder). No INSERT /
  UPDATE / DELETE for authenticated or anon: only the service role writes. A trigger blocks UPDATE for everyone.
  DELETE is deliberately NOT blocked: account erasure (ON DELETE CASCADE from profiles) and retention must work.
- live_mode changes go through the existing crc_update policy (account managers only). An owner who can edit
  the flow can also switch the mode; the dashboard shows a confirmation step.

## Deploy order
1. this migration  2. edge functions (vapi-webhook)  3. update the Vapi request_human_transfer tool schema
(optional parameters department, caller_language)  4. set live_mode = 'shadow' for one account, review
call_routing_decisions, then 'enforce'.

## Rollback
UPDATE call_routing_configs SET live_mode = 'off';   -- instant, behaviour returns to the legacy chain
(The columns and table are harmless when unused; drop statements are at the bottom, commented.)
*/

ALTER TABLE public.call_routing_configs
  ADD COLUMN IF NOT EXISTS live_mode text NOT NULL DEFAULT 'off';

ALTER TABLE public.call_routing_configs DROP CONSTRAINT IF EXISTS call_routing_live_mode_check;
ALTER TABLE public.call_routing_configs
  ADD CONSTRAINT call_routing_live_mode_check CHECK (live_mode IN ('off', 'shadow', 'enforce'));

-- Shadow/enforce only make sense for a flow that was published. Existing rows are all 'off', so this is safe.
ALTER TABLE public.call_routing_configs DROP CONSTRAINT IF EXISTS call_routing_live_requires_published;
ALTER TABLE public.call_routing_configs
  ADD CONSTRAINT call_routing_live_requires_published CHECK (live_mode = 'off' OR published IS NOT NULL);

-- Switching live_mode must not bump updated_at: that column is the optimistic lock of the flow editor, and a mode
-- switch from another tab would otherwise make an open editor fail with "changed elsewhere".
CREATE OR REPLACE FUNCTION public.call_routing_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.live_mode IS DISTINCT FROM OLD.live_mode
     AND (to_jsonb(NEW) - 'live_mode' - 'updated_at' - 'updated_by') IS NOT DISTINCT FROM (to_jsonb(OLD) - 'live_mode' - 'updated_at' - 'updated_by') THEN
    NEW.updated_at := OLD.updated_at;
    RETURN NEW;
  END IF;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

ALTER TABLE public.calls
  ADD COLUMN IF NOT EXISTS routing_language_hint text,
  ADD COLUMN IF NOT EXISTS routing_department_hint text;

ALTER TABLE public.calls DROP CONSTRAINT IF EXISTS calls_routing_hint_len_check;
ALTER TABLE public.calls
  ADD CONSTRAINT calls_routing_hint_len_check CHECK (
    (routing_language_hint IS NULL OR char_length(routing_language_hint) <= 60)
    AND (routing_department_hint IS NULL OR char_length(routing_department_hint) <= 80)
  );

-- Platform kill switch (staff-controlled, per capability and per organisation). Stopping it sends every transfer back
-- to the legacy chain; it never blocks a call. The guard fails closed, which here means "legacy routing".
INSERT INTO public.kill_switches (key, label, description, risk)
VALUES ('call_routing_live', 'Live call routing', 'Stops published-flow routing of live transfers (language / department / hours). Transfers fall back to the forwarding number and on-call rules.', 'high')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.call_routing_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  vapi_call_id text NOT NULL CHECK (char_length(vapi_call_id) BETWEEN 1 AND 200),
  mode text NOT NULL CHECK (mode IN ('shadow', 'enforce')),
  config_version integer NOT NULL CHECK (config_version >= 0),
  matched_rule_id text CHECK (matched_rule_id IS NULL OR char_length(matched_rule_id) <= 64),
  matched_rule_kind text CHECK (matched_rule_kind IS NULL OR matched_rule_kind IN ('emergency', 'holiday', 'hours', 'language', 'department')),
  language_key text CHECK (language_key IS NULL OR char_length(language_key) <= 40),
  department_id text CHECK (department_id IS NULL OR char_length(department_id) <= 64),
  chosen_kind text NOT NULL CHECK (chosen_kind IN ('dial', 'ai', 'voicemail')),
  chosen_stage text NOT NULL CHECK (chosen_stage IN ('rule', 'overflow', 'fallback', 'voicemail')),
  applied_source text NOT NULL CHECK (applied_source IN ('legacy', 'config', 'config_no_transfer')),
  reason text CHECK (reason IS NULL OR char_length(reason) <= 80),
  differs_from_legacy boolean NOT NULL,
  emergency boolean NOT NULL DEFAULT false,
  human_requested boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT call_routing_decisions_one_per_call UNIQUE (account_owner_id, vapi_call_id)
);

CREATE INDEX IF NOT EXISTS idx_call_routing_decisions_account_time
  ON public.call_routing_decisions (account_owner_id, created_at DESC);

ALTER TABLE public.call_routing_decisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "crd_select" ON public.call_routing_decisions;
CREATE POLICY "crd_select" ON public.call_routing_decisions FOR SELECT TO authenticated
  USING (account_owner_id = public.get_account_owner_id() AND public.call_routing_can_manage());

REVOKE ALL ON public.call_routing_decisions FROM anon, authenticated;
GRANT SELECT ON public.call_routing_decisions TO authenticated;

CREATE OR REPLACE FUNCTION public.call_routing_decisions_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'call_routing_decisions rows are immutable';
END;
$$;

DROP TRIGGER IF EXISTS trg_call_routing_decisions_immutable ON public.call_routing_decisions;
CREATE TRIGGER trg_call_routing_decisions_immutable
  BEFORE UPDATE ON public.call_routing_decisions
  FOR EACH ROW EXECUTE FUNCTION public.call_routing_decisions_immutable();

-- Retention: audit rows older than the keep window are deleted in bounded batches (10 000 per run, daily), so a
-- backlog drains over several runs instead of holding a long lock. At least 30 days are always kept.
CREATE OR REPLACE FUNCTION public.call_routing_decisions_prune(p_keep interval DEFAULT interval '400 days')
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deleted integer;
BEGIN
  IF p_keep < interval '30 days' THEN
    RAISE EXCEPTION 'call_routing_decisions_prune: keep must be at least 30 days';
  END IF;
  DELETE FROM public.call_routing_decisions
   WHERE id IN (
     SELECT id FROM public.call_routing_decisions
      WHERE created_at < now() - p_keep
      ORDER BY created_at
      LIMIT 10000
   );
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.call_routing_decisions_prune(interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.call_routing_decisions_prune(interval) TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('vireek-call-routing-decisions-prune', '20 3 * * *', 'select public.call_routing_decisions_prune()');
  ELSE
    RAISE NOTICE 'pg_cron not enabled: run select public.call_routing_decisions_prune() daily from an external scheduler.';
  END IF;
END $$;

/* Rollback (manual):
DROP TABLE IF EXISTS public.call_routing_decisions;
DROP FUNCTION IF EXISTS public.call_routing_decisions_immutable();
ALTER TABLE public.calls DROP COLUMN IF EXISTS routing_language_hint, DROP COLUMN IF EXISTS routing_department_hint;
ALTER TABLE public.call_routing_configs DROP CONSTRAINT IF EXISTS call_routing_live_requires_published;
CREATE OR REPLACE FUNCTION public.call_routing_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at := clock_timestamp(); RETURN NEW; END; $$;
DELETE FROM public.kill_switches WHERE key = 'call_routing_live';
DROP FUNCTION IF EXISTS public.call_routing_decisions_prune(interval);
-- if pg_cron is enabled: SELECT cron.unschedule('vireek-call-routing-decisions-prune');
ALTER TABLE public.call_routing_configs DROP COLUMN IF EXISTS live_mode;
*/
