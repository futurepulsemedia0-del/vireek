/*
  # CSR desk hardening: call claims + audit integrity

  Extends 20270401000100_csr_screen_pop.sql (does not replace it).

  1. csr_call_claims: one active claim per call so two CSRs cannot work (book / quote / transfer) the same call.
     A claim lives 120 s and is renewed by the holder's heartbeat; a crashed browser frees the call by itself.
     Writes happen ONLY through csr_claim_call() / csr_release_call(); clients have SELECT only.
  2. csr_call_actions: actor_id is forced to auth.uid() for end users (a CSR could previously write any actor_id),
     detail is capped at 4 KB, and the action list gains 'claim' and 'release'.

  Requires: get_account_owner_id(), has_account_permission(text), public.calls, csr_call_actions.
  Rollback: DROP FUNCTION csr_claim_call(uuid), csr_release_call(uuid); DROP TABLE csr_call_claims;
            DROP TRIGGER csr_call_actions_force_actor ON csr_call_actions; DROP FUNCTION csr_call_actions_force_actor();
            ALTER TABLE csr_call_actions DROP CONSTRAINT csr_call_actions_detail_size;
  STATUS: written against the zip's schema, NOT executed (no Postgres available when authored).
*/

-- ------------------------------------------------------------ audit integrity

DO $$
DECLARE c text;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.csr_call_actions'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%action%book%'
  LOOP
    EXECUTE format('ALTER TABLE public.csr_call_actions DROP CONSTRAINT %I', c);
  END LOOP;
END $$;

ALTER TABLE public.csr_call_actions
  ADD CONSTRAINT csr_call_actions_action_check CHECK (action IN ('book', 'quote', 'transfer', 'claim', 'release'));

ALTER TABLE public.csr_call_actions
  ADD CONSTRAINT csr_call_actions_detail_size CHECK (octet_length(detail::text) <= 4096) NOT VALID;

CREATE OR REPLACE FUNCTION public.csr_call_actions_force_actor()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  -- End users (JWT present) can only record themselves. Service-role inserts keep the actor they pass.
  IF auth.uid() IS NOT NULL THEN
    NEW.actor_id := auth.uid();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS csr_call_actions_force_actor ON public.csr_call_actions;
CREATE TRIGGER csr_call_actions_force_actor
  BEFORE INSERT ON public.csr_call_actions
  FOR EACH ROW EXECUTE FUNCTION public.csr_call_actions_force_actor();

-- ------------------------------------------------------------ claims

CREATE TABLE IF NOT EXISTS public.csr_call_claims (
  call_id uuid PRIMARY KEY REFERENCES public.calls(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  claimed_by uuid NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_csr_call_claims_user ON public.csr_call_claims (user_id, expires_at DESC);

ALTER TABLE public.csr_call_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_csr_call_claims" ON public.csr_call_claims;
CREATE POLICY "select_own_csr_call_claims" ON public.csr_call_claims
  FOR SELECT TO authenticated USING (user_id = public.get_account_owner_id());
-- No INSERT/UPDATE/DELETE policy: all writes go through the SECURITY DEFINER functions below.

CREATE OR REPLACE FUNCTION public.csr_claim_call(p_call_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid := public.get_account_owner_id();
  v_call_owner uuid;
  v_row public.csr_call_claims;
  v_new boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT public.has_account_permission('can_view_all_jobs') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

  -- SECURITY DEFINER bypasses RLS, so tenant ownership is checked explicitly.
  SELECT c.user_id INTO v_call_owner FROM public.calls c WHERE c.id = p_call_id;
  IF NOT FOUND OR v_owner IS NULL OR v_call_owner <> v_owner THEN
    RAISE EXCEPTION 'call_not_found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.csr_call_claims AS k (call_id, user_id, claimed_by, claimed_at, expires_at)
  VALUES (p_call_id, v_owner, v_uid, now(), now() + interval '120 seconds')
  ON CONFLICT (call_id) DO UPDATE
    SET claimed_by = EXCLUDED.claimed_by,
        claimed_at = CASE WHEN k.claimed_by = EXCLUDED.claimed_by AND k.expires_at > now() THEN k.claimed_at ELSE now() END,
        expires_at = EXCLUDED.expires_at
    WHERE k.claimed_by = v_uid OR k.expires_at <= now()
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    SELECT * INTO v_row FROM public.csr_call_claims WHERE call_id = p_call_id;
    RETURN jsonb_build_object('ok', false, 'claimed_by', v_row.claimed_by, 'expires_at', v_row.expires_at);
  END IF;

  -- Audit only when the claim actually changed hands (a heartbeat renewal is not an event).
  v_new := v_row.claimed_at >= now() - interval '2 seconds';
  IF v_new THEN
    INSERT INTO public.csr_call_actions (user_id, actor_id, call_id, action, status, detail)
    VALUES (v_owner, v_uid, p_call_id, 'claim', 'success', '{}'::jsonb);
  END IF;

  RETURN jsonb_build_object('ok', true, 'claimed_by', v_row.claimed_by, 'expires_at', v_row.expires_at);
END;
$$;

CREATE OR REPLACE FUNCTION public.csr_release_call(p_call_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_owner uuid := public.get_account_owner_id();
  v_deleted int;
BEGIN
  IF v_uid IS NULL OR v_owner IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  DELETE FROM public.csr_call_claims WHERE call_id = p_call_id AND user_id = v_owner AND claimed_by = v_uid;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  IF v_deleted > 0 THEN
    INSERT INTO public.csr_call_actions (user_id, actor_id, call_id, action, status, detail)
    VALUES (v_owner, v_uid, p_call_id, 'release', 'success', '{}'::jsonb);
  END IF;
  RETURN v_deleted > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.csr_claim_call(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.csr_release_call(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.csr_claim_call(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.csr_release_call(uuid) TO authenticated;
