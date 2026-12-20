/*
  # search_knowledge hardening

  Capability: the `search_knowledge` voice tool (and every other reader of
  `search_knowledge_articles`) answering from a tenant's own knowledge base.

  ## What this fixes (each verified by running the previous migrations on Postgres 16)

  1. record_knowledge_gap() was SECURITY DEFINER with no tenant check and with
     EXECUTE left on PUBLIC. `anon` or any signed-in user could insert a gap
     for ANY tenant, and the boundary trigger then fired a
     `knowledge.boundary_critical` activity event for the victim tenant
     (which playbooks can turn into SMS/email). Now: signed-in callers can only
     write to their own account, p_call_id must belong to that tenant, and
     EXECUTE is revoked from PUBLIC/anon.
  2. touch_knowledge_articles() was callable by `anon` (auth.uid() IS NULL
     passed its tenant check). EXECUTE revoked from PUBLIC/anon.
  3. search_knowledge_articles() with p_audience = NULL returned 'team' rows
     (fail-open). NULL now means "only audience = 'all'".
  4. Query embeddings were compared against article vectors produced by a
     different embedding model (same 1024 dims, different space). New optional
     p_embedding_model restricts the semantic leg to vectors from that model.
  5. Lexical leg required EVERY query word to match (websearch_to_tsquery is
     AND). "do you offer a warranty on parts" never matched "two year parts
     warranty". Now, when the strict query finds nothing, a loose OR query is
     tried and the hits are tagged match_mode = 'lexical_loose' so the
     epistemic classifier treats them as a lead, never as a stated fact.
  6. LIMIT 25 was applied without ORDER BY inside the lexical/semantic CTEs;
     it now takes the top 25 by rank explicitly.
  7. knowledge_requeue_model_mismatch(): marks vectors from another model as
     stale (bounded, service_role only) so changing COHERE_EMBED_MODEL heals
     itself through the existing knowledge-embed queue.

  ## Compatibility
  Return columns of search_knowledge_articles keep their names and order;
  `match_mode` is appended. The new argument has a default, so existing named
  calls (src/lib/knowledge.ts) keep working. The old 5-argument overload is
  dropped first to avoid PostgREST overload ambiguity.

  ## Rollback
  Re-apply the function bodies from 20260921000000 / 20261204000000, then
  GRANT EXECUTE ... TO PUBLIC if (and only if) you really want the old
  exposure back. DROP FUNCTION public.knowledge_requeue_model_mismatch(text, uuid, integer).
*/

-- =============================================================
-- 1. record_knowledge_gap — tenant guard + privileges
-- =============================================================

CREATE OR REPLACE FUNCTION public.record_knowledge_gap(
  p_user_id uuid,
  p_question text,
  p_source text DEFAULT 'voice',
  p_call_id uuid DEFAULT NULL,
  p_boundary_type text DEFAULT 'no_coverage',
  p_best_score numeric DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_key text;
  v_id uuid;
  v_boundary text := CASE WHEN p_boundary_type IN ('no_coverage', 'weak_match') THEN p_boundary_type ELSE 'no_coverage' END;
  v_source text := CASE WHEN p_source IN ('voice', 'chat', 'dashboard', 'sms') THEN p_source ELSE 'voice' END;
  v_call_id uuid := p_call_id;
BEGIN
  IF p_user_id IS NULL OR p_question IS NULL OR length(trim(p_question)) < 3 THEN
    RETURN NULL;
  END IF;

  -- Definer rights, so scope the write. auth.uid() is NULL for the service role
  -- (edge functions, which resolve the tenant upstream); a signed-in client may
  -- only record gaps for its own account.
  IF auth.uid() IS NOT NULL AND p_user_id IS DISTINCT FROM public.get_account_owner_id() THEN
    RETURN NULL;
  END IF;

  -- A call id is only kept if it belongs to this tenant.
  IF v_call_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.calls c WHERE c.id = v_call_id AND c.user_id = p_user_id
  ) THEN
    v_call_id := NULL;
  END IF;

  v_key := left(lower(regexp_replace(trim(p_question), '\s+', ' ', 'g')), 300);

  INSERT INTO knowledge_gaps (user_id, question, question_key, source, sample_call_id, boundary_type, best_score)
  VALUES (p_user_id, left(trim(p_question), 500), v_key, v_source, v_call_id, v_boundary, p_best_score)
  ON CONFLICT (user_id, question_key) DO UPDATE
    SET asked_count = knowledge_gaps.asked_count + 1,
        last_asked_at = now(),
        sample_call_id = COALESCE(EXCLUDED.sample_call_id, knowledge_gaps.sample_call_id),
        boundary_type = EXCLUDED.boundary_type,
        best_score = EXCLUDED.best_score,
        status = CASE WHEN knowledge_gaps.status = 'dismissed' THEN 'dismissed' ELSE 'open' END
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_knowledge_gap(uuid, text, text, uuid, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_knowledge_gap(uuid, text, text, uuid, text, numeric) TO authenticated, service_role;

-- =============================================================
-- 2. touch_knowledge_articles — no anonymous callers
-- =============================================================

REVOKE ALL ON FUNCTION public.touch_knowledge_articles(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_knowledge_articles(uuid[]) TO authenticated, service_role;

-- =============================================================
-- 3. search_knowledge_articles — fail-closed audience, model pin, loose lexical fallback
-- =============================================================

DROP FUNCTION IF EXISTS public.search_knowledge_articles(uuid, text, double precision[], text, integer);

CREATE OR REPLACE FUNCTION public.search_knowledge_articles(
  p_user_id uuid,
  p_query text,
  p_embedding double precision[] DEFAULT NULL,
  p_audience text DEFAULT NULL,
  p_limit integer DEFAULT 5,
  p_embedding_model text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  title text,
  summary text,
  body text,
  category text,
  audience text,
  score double precision,
  lexical_rank integer,
  semantic_rank integer,
  semantic_similarity double precision,
  match_mode text
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH base AS (
    SELECT a.*
    FROM knowledge_articles a
    WHERE a.user_id = p_user_id
      AND a.status = 'published'
      AND (a.expires_on IS NULL OR a.expires_on >= CURRENT_DATE)
      -- Fail closed: a NULL p_audience matches only audience = 'all'.
      AND (a.audience = 'all' OR a.audience = p_audience)
  ),
  q AS (
    SELECT websearch_to_tsquery('english', left(COALESCE(p_query, ''), 500)) AS strict_q
  ),
  q2 AS (
    SELECT
      strict_q,
      CASE
        WHEN strict_q::text = '' OR position('!' IN strict_q::text) > 0 THEN NULL
        ELSE replace(strict_q::text, ' & ', ' | ')::tsquery
      END AS loose_q
    FROM q
  ),
  lex_strict AS (
    SELECT r.id, r.rnk
    FROM (
      SELECT b.id,
             ROW_NUMBER() OVER (ORDER BY ts_rank_cd(b.search_vector, q2.strict_q) DESC, b.id)::integer AS rnk
      FROM base b, q2
      WHERE q2.strict_q::text <> '' AND b.search_vector @@ q2.strict_q
    ) r
    ORDER BY r.rnk
    LIMIT 25
  ),
  lex_loose AS (
    SELECT r.id, r.rnk
    FROM (
      SELECT b.id,
             ROW_NUMBER() OVER (ORDER BY ts_rank_cd(b.search_vector, q2.loose_q) DESC, b.id)::integer AS rnk
      FROM base b, q2
      WHERE q2.loose_q IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM lex_strict)
        AND b.search_vector @@ q2.loose_q
    ) r
    ORDER BY r.rnk
    LIMIT 25
  ),
  lexical AS (
    SELECT id, rnk, false AS loose FROM lex_strict
    UNION ALL
    SELECT id, rnk, true AS loose FROM lex_loose
  ),
  semantic AS (
    SELECT r.id, r.rnk, r.sim
    FROM (
      SELECT b.id,
             public.array_cosine_similarity(b.embedding, p_embedding) AS sim,
             ROW_NUMBER() OVER (ORDER BY public.array_cosine_similarity(b.embedding, p_embedding) DESC, b.id)::integer AS rnk
      FROM base b
      WHERE p_embedding IS NOT NULL
        AND b.embedding IS NOT NULL
        AND (p_embedding_model IS NULL OR b.embedding_model = p_embedding_model)
        AND public.array_cosine_similarity(b.embedding, p_embedding) > 0.25
    ) r
    ORDER BY r.rnk
    LIMIT 25
  ),
  fused AS (
    SELECT
      COALESCE(l.id, s.id) AS id,
      COALESCE(1.0 / (60 + l.rnk), 0) + COALESCE(1.0 / (60 + s.rnk), 0) AS score,
      l.rnk AS lexical_rank,
      s.rnk AS semantic_rank,
      COALESCE(s.sim, 0) AS semantic_similarity,
      CASE
        WHEN l.id IS NOT NULL AND NOT l.loose THEN 'lexical'
        WHEN s.id IS NOT NULL THEN 'semantic'
        ELSE 'lexical_loose'
      END AS match_mode
    FROM lexical l
    FULL OUTER JOIN semantic s ON s.id = l.id
  )
  SELECT
    b.id, b.title, b.summary, b.body, b.category, b.audience,
    f.score, f.lexical_rank, f.semantic_rank, f.semantic_similarity, f.match_mode
  FROM fused f
  JOIN base b ON b.id = f.id
  ORDER BY f.score DESC, b.usage_count DESC, b.id
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 5), 20));
$$;

REVOKE ALL ON FUNCTION public.search_knowledge_articles(uuid, text, double precision[], text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_knowledge_articles(uuid, text, double precision[], text, integer, text)
  TO authenticated, service_role;

-- =============================================================
-- 4. Re-embed vectors produced by a different model
-- =============================================================

CREATE OR REPLACE FUNCTION public.knowledge_requeue_model_mismatch(
  p_model text,
  p_user_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 200
)
RETURNS integer
LANGUAGE sql
SET search_path = public
AS $$
  WITH picked AS (
    SELECT a.id
    FROM knowledge_articles a
    WHERE a.embedding IS NOT NULL
      AND a.embedding_stale = false
      AND a.status <> 'archived'
      AND a.embedding_model IS DISTINCT FROM p_model
      AND (p_user_id IS NULL OR a.user_id = p_user_id)
    ORDER BY a.updated_at
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 200), 1000))
    FOR UPDATE SKIP LOCKED
  ),
  upd AS (
    UPDATE knowledge_articles a
       SET embedding_stale = true
      FROM picked
     WHERE a.id = picked.id
    RETURNING 1
  )
  SELECT count(*)::integer FROM upd;
$$;

REVOKE ALL ON FUNCTION public.knowledge_requeue_model_mismatch(text, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.knowledge_requeue_model_mismatch(text, uuid, integer) TO service_role;
