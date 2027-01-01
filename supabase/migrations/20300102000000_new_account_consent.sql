/*
  # Explicit consent for accounts created outside the signup form
  (Google / One Tap / email code from /login). Before this, legal_acceptance_status() assumed such
  accounts had accepted whatever was already effective, with no evidence row.

  Accounts created BEFORE this migration ran are unaffected.
  Idempotent. Run AFTER 20290312000000_terms_acceptance_evidence.sql.

  Rollback: re-run the "CREATE OR REPLACE FUNCTION public.legal_acceptance_status()" block of
  20290312000000, then: ALTER TABLE public.legal_gate_settings DROP COLUMN explicit_consent_since;
*/

ALTER TABLE public.legal_gate_settings ADD COLUMN IF NOT EXISTS explicit_consent_since timestamptz;
UPDATE public.legal_gate_settings SET explicit_consent_since = now() WHERE id AND explicit_consent_since IS NULL;

CREATE OR REPLACE FUNCTION public.legal_acceptance_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_created timestamptz;
  v_required jsonb;
  v_grace integer := public.legal_grace_days();
  v_skip text[] := COALESCE((SELECT non_gating_doc_keys FROM public.legal_gate_settings WHERE id), ARRAY['msa']::text[]);
  v_since timestamptz := (SELECT explicit_consent_since FROM public.legal_gate_settings WHERE id);
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('decision', 'ok', 'required', '[]'::jsonb);
  END IF;
  SELECT created_at INTO v_created FROM profiles WHERE id = v_uid;

  -- New account with no screen-based acceptance yet: ask for every gating document, no grace.
  IF v_created IS NOT NULL AND v_created >= v_since AND NOT EXISTS (
    SELECT 1 FROM legal_acceptances a WHERE a.user_id = v_uid AND a.source IN ('signup', 'gate', 'settings')
  ) THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'doc_key', l.doc_key, 'version_id', l.id, 'version', l.version, 'title', l.title,
        'effective_at', l.effective_at, 'content_path', l.content_path, 'accepted_version', 0,
        'deadline', NULL, 'blocking', true, 'versions', '[]'::jsonb
      ) ORDER BY l.doc_key), '[]'::jsonb)
    INTO v_required
    FROM (
      SELECT DISTINCT ON (doc_key) id, doc_key, version, title, effective_at, content_path
      FROM legal_document_versions
      WHERE status = 'published' AND effective_at <= now() AND doc_key <> ALL (v_skip)
      ORDER BY doc_key, version DESC
    ) l;
    RETURN jsonb_build_object(
      'decision', CASE WHEN jsonb_array_length(v_required) > 0 THEN 'must_accept' ELSE 'ok' END,
      'reason', 'new_account',
      'required', v_required
    );
  END IF;

  IF v_created IS NULL THEN
    v_created := now();
  END IF;

  WITH docs AS (
    SELECT DISTINCT doc_key FROM legal_document_versions WHERE status = 'published' AND doc_key <> ALL (v_skip)
  ),
  accepted AS (
    SELECT d.doc_key,
           COALESCE(
             (SELECT max(a.version) FROM legal_acceptances a
               WHERE a.user_id = v_uid AND a.doc_key = d.doc_key AND a.source IN ('signup', 'gate', 'settings')),
             (SELECT max(v.version) FROM legal_document_versions v
               WHERE v.doc_key = d.doc_key AND v.status = 'published' AND v.effective_at <= v_created),
             0
           ) AS accepted_version
    FROM docs d
  ),
  pending AS (
    SELECT v.*, ac.accepted_version
    FROM legal_document_versions v
    JOIN accepted ac ON ac.doc_key = v.doc_key
    WHERE v.status = 'published' AND v.is_material AND v.effective_at <= now() AND v.version > ac.accepted_version
  ),
  per_doc AS (
    SELECT DISTINCT ON (p.doc_key) p.id, p.doc_key, p.version, p.title, p.effective_at, p.content_path, p.accepted_version,
           (SELECT min(q.effective_at) FROM pending q WHERE q.doc_key = p.doc_key) + make_interval(days => v_grace) AS deadline
    FROM pending p ORDER BY p.doc_key, p.version DESC
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'doc_key', l.doc_key, 'version_id', l.id, 'version', l.version, 'title', l.title,
      'effective_at', l.effective_at, 'content_path', l.content_path, 'accepted_version', l.accepted_version,
      'deadline', l.deadline, 'blocking', l.deadline <= now(),
      'versions', (SELECT jsonb_agg(jsonb_build_object('version', p.version, 'effective_at', p.effective_at, 'changes', p.changes) ORDER BY p.version)
                   FROM pending p WHERE p.doc_key = l.doc_key)
    ) ORDER BY l.doc_key), '[]'::jsonb)
  INTO v_required FROM per_doc l;

  RETURN jsonb_build_object(
    'decision', CASE WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(v_required) e WHERE (e->>'blocking')::boolean) THEN 'must_accept' ELSE 'ok' END,
    'required', v_required
  );
END;
$$;
REVOKE ALL ON FUNCTION public.legal_acceptance_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.legal_acceptance_status() TO authenticated;
