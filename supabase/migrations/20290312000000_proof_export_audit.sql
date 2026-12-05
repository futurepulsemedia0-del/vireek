/*
  # Proof Ledger auditor export — audit trail (run AFTER 20280402000000, 20280402000200)

  One row per request for a de-identified evidence package (edge function results-plan-auditor-export).
  The row is written as 'started' BEFORE any ledger row is read, then moved once to 'completed' or 'failed'.
  Contains NO ledger content and no pseudonym key: only counts, the range, the package hash and the head hash.

  - Idempotent: safe to run twice.
  - RLS: the account owner and Vireek staff can read; nobody but service_role writes.
  - A row can change only once (started -> completed|failed); finished rows cannot be altered or deleted,
    except by the account-erasure cascade (trigger depth > 1), same rule as proof_ledger.

  ## Rollback (only if nothing has been exported yet; otherwise export the rows first)
    DROP TABLE IF EXISTS public.proof_export_audit;
    DROP FUNCTION IF EXISTS public.proof_export_audit_guard();
*/

CREATE TABLE IF NOT EXISTS public.proof_export_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL,
  status text NOT NULL DEFAULT 'started' CHECK (status IN ('started', 'completed', 'failed')),
  recipient text CHECK (recipient IS NULL OR char_length(recipient) <= 120),
  purpose text CHECK (purpose IS NULL OR char_length(purpose) <= 300),
  from_seq bigint CHECK (from_seq IS NULL OR from_seq >= 1),
  to_seq bigint CHECK (to_seq IS NULL OR to_seq >= 1),
  row_count integer CHECK (row_count IS NULL OR row_count >= 0),
  rows_sha256 text CHECK (rows_sha256 IS NULL OR rows_sha256 ~ '^[0-9a-f]{64}$'),
  head_hash text CHECK (head_hash IS NULL OR head_hash ~ '^[0-9a-f]{64}$'),
  deid_version text,
  error_code text CHECK (error_code IS NULL OR char_length(error_code) <= 40),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT proof_export_audit_range CHECK (from_seq IS NULL OR to_seq IS NULL OR from_seq <= to_seq),
  CONSTRAINT proof_export_audit_done CHECK ((status = 'started' AND completed_at IS NULL) OR (status <> 'started' AND completed_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_proof_export_audit_user ON public.proof_export_audit (user_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.proof_export_audit_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN RETURN OLD; END IF; -- account erasure cascade
  IF TG_OP = 'UPDATE' AND OLD.status = 'started' AND NEW.status IN ('completed', 'failed')
     AND NEW.id = OLD.id AND NEW.user_id = OLD.user_id AND NEW.requested_by = OLD.requested_by AND NEW.created_at = OLD.created_at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'proof_export_audit is write-once (% is not allowed)', TG_OP USING ERRCODE = 'insufficient_privilege';
END $$;

DROP TRIGGER IF EXISTS trg_proof_export_audit_guard ON public.proof_export_audit;
CREATE TRIGGER trg_proof_export_audit_guard BEFORE UPDATE OR DELETE ON public.proof_export_audit
  FOR EACH ROW EXECUTE FUNCTION public.proof_export_audit_guard();

ALTER TABLE public.proof_export_audit ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "select_own_proof_export_audit" ON public.proof_export_audit;
CREATE POLICY "select_own_proof_export_audit" ON public.proof_export_audit
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
DROP POLICY IF EXISTS "staff_select_proof_export_audit" ON public.proof_export_audit;
CREATE POLICY "staff_select_proof_export_audit" ON public.proof_export_audit
  FOR SELECT TO authenticated USING (public.is_vireek_staff(auth.uid()));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.proof_export_audit FROM anon, authenticated;
REVOKE ALL ON public.proof_export_audit FROM anon;
