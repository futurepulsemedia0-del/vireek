/*
  # Lead priority scoring (explainable)

  lead_priority_scores   one row per lead: score 0-100, grade, per-factor `reasons`,
                         the exact `inputs` used, model version + config hash (reproducible).
  lead_scoring_settings  one row per account: partial config overrides (weights, source/trade
                         fits, response-time steps, grade cuts). Validated in code
                         (normalizeConfig) and size/shape-checked here.

  Deliberately SEPARATE from the marketing `lead_scores` table (engagement scoring written by
  marketing-engine-tick): two scorers writing one row would overwrite each other.

  Access: account members SELECT (user_id = get_account_owner_id()). NO client write policies —
  every write goes through the service-role `lead-scoring` edge function, which enforces the
  owner / can_manage_team gate. Safe to re-run.

  Rollback: DROP TABLE lead_priority_scores, lead_scoring_settings;  (derived data only).
*/

CREATE TABLE IF NOT EXISTS public.lead_priority_scores (
  lead_id uuid PRIMARY KEY REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  score smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
  grade text NOT NULL CHECK (grade IN ('hot', 'warm', 'cold')),
  reasons jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(reasons) = 'array'),
  inputs jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(inputs) = 'object'),
  model_version text NOT NULL CHECK (char_length(model_version) <= 40),
  config_hash text NOT NULL CHECK (char_length(config_hash) <= 16),
  scored_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lead_priority_scores_user_score
  ON public.lead_priority_scores (user_id, score DESC);

CREATE TABLE IF NOT EXISTS public.lead_scoring_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  config jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(config) = 'object' AND pg_column_size(config) <= 20000),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.lead_priority_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_scoring_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_account_lead_priority_scores" ON public.lead_priority_scores;
CREATE POLICY "select_account_lead_priority_scores" ON public.lead_priority_scores
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());

DROP POLICY IF EXISTS "select_account_lead_scoring_settings" ON public.lead_scoring_settings;
CREATE POLICY "select_account_lead_scoring_settings" ON public.lead_scoring_settings
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
