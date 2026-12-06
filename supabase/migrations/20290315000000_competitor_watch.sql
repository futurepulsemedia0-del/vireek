/*
# Competitive-intelligence tracker (staff only)

## Why
Product, pricing and sales need to notice when a competitor changes a PUBLIC pricing or changelog page. Staff list the
pages to watch; the edge function `competitor-watch-run` fetches each page (robots.txt honoured, public pages only,
never a logged-in area), keeps a normalised copy, and stores what changed.

## What this adds (purely additive)
- competitor_watch            one row per watched page: competitor, source URL, kind, enabled, last checked, last status,
                              change summary. The fetched text is kept in `content_text` (the baseline for the next diff).
- competitor_watch_snapshots  one row per detected change (or first baseline): hashes, a capped line diff, a short summary.
- competitor_watch_before_write()  BEFORE INSERT/UPDATE: trims text, caps the list at 100 sources, makes source_url,
                              created_at and created_by immutable, stamps updated_at, and (for signed-in users) makes the
                              machine-owned state columns untouchable.

## Security model
- Vireek-internal data, NOT tenant data: no account_owner_id; never readable by customer accounts.
- RLS is ON. Every policy requires is_vireek_staff((select auth.uid())). anon has no privileges.
- Column-level grants: signed-in staff may read everything EXCEPT content_text, may INSERT only
  (competitor, source_url, source_kind, enabled) and UPDATE only (competitor, source_kind, enabled). The state columns
  (last_checked_at, last_status, last_error_code, last_changed_at, change_summary, content_hash, content_text) are written
  only by the service role (the edge function). Snapshots: staff SELECT only; inserts/deletes are service role only.
- source_url must be https, without credentials. The fetcher re-validates it at run time (SSRF guard) because a
  database check cannot see DNS.
- The summary and diff hold short excerpts of third-party public text, for internal analysis only. Do not copy them
  into customer-facing material (TODO(counsel): confirm the policy for quoting competitor pages).

## Requires
is_vireek_staff(uuid), auth.users.

## Rollback (manual, destructive; export first if you need the history)
DROP TABLE public.competitor_watch_snapshots;
DROP TABLE public.competitor_watch;
DROP FUNCTION public.competitor_watch_before_write();
*/

-- rollback: see the commented block above (snapshots first, then the table, then the trigger function).

DO $$
BEGIN
  IF to_regprocedure('public.is_vireek_staff(uuid)') IS NULL THEN
    RAISE EXCEPTION 'competitor_watch: prerequisite missing (is_vireek_staff)';
  END IF;
END $$;

-- 1. Watched pages ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.competitor_watch (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competitor text NOT NULL CHECK (char_length(btrim(competitor)) BETWEEN 1 AND 120),
  source_url text NOT NULL CHECK (
    char_length(source_url) BETWEEN 12 AND 2000
    AND source_url ~* '^https://[^/?#@[:space:]]+([/?#]|$)'
    AND source_url !~ '[[:space:]]'
  ),
  source_kind text NOT NULL DEFAULT 'pricing' CHECK (source_kind IN ('pricing', 'changelog', 'other')),
  enabled boolean NOT NULL DEFAULT true,
  -- Machine-owned state (service role only):
  last_checked_at timestamptz,
  last_status text CHECK (last_status IS NULL OR last_status IN ('first_snapshot', 'unchanged', 'changed', 'blocked_robots', 'failed')),
  last_error_code text CHECK (last_error_code IS NULL OR char_length(last_error_code) <= 40),
  last_changed_at timestamptz,
  change_summary text CHECK (change_summary IS NULL OR char_length(change_summary) <= 1000),
  content_hash text CHECK (content_hash IS NULL OR content_hash ~ '^[0-9a-f]{64}$'),
  content_text text CHECK (content_text IS NULL OR char_length(content_text) <= 150000),
  created_by uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- One row per exact URL (case-insensitive host/path differences are the owner's call).
CREATE UNIQUE INDEX IF NOT EXISTS uq_competitor_watch_source_url ON public.competitor_watch (source_url);
CREATE INDEX IF NOT EXISTS idx_competitor_watch_competitor ON public.competitor_watch (lower(competitor), source_kind);

COMMENT ON TABLE public.competitor_watch IS 'Vireek-internal competitive-intelligence sources (public pages only). Staff only (RLS). Not tenant data.';

-- 2. Change history -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.competitor_watch_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  watch_id uuid NOT NULL REFERENCES public.competitor_watch(id) ON DELETE CASCADE,
  checked_at timestamptz NOT NULL DEFAULT now(),
  previous_hash text CHECK (previous_hash IS NULL OR previous_hash ~ '^[0-9a-f]{64}$'),
  content_hash text NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  added_count integer NOT NULL DEFAULT 0 CHECK (added_count >= 0),
  removed_count integer NOT NULL DEFAULT 0 CHECK (removed_count >= 0),
  -- {"added":[...],"removed":[...],"truncated":bool}; capped by the function, bounded here too.
  diff jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(diff) <= 200000),
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 1000),
  -- A retried or concurrent run cannot record the same transition twice.
  CONSTRAINT competitor_watch_snapshots_transition UNIQUE (watch_id, previous_hash, content_hash)
);

CREATE INDEX IF NOT EXISTS idx_competitor_watch_snapshots_watch
  ON public.competitor_watch_snapshots (watch_id, checked_at DESC);

COMMENT ON TABLE public.competitor_watch_snapshots IS 'Detected changes on watched competitor pages. Staff read only; written by competitor-watch-run (service role).';

-- 3. Write-time rules ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.competitor_watch_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.competitor := btrim(NEW.competitor);
  NEW.source_url := btrim(NEW.source_url);

  IF TG_OP = 'INSERT' THEN
    IF (SELECT count(*) FROM public.competitor_watch) >= 100 THEN
      RAISE EXCEPTION 'competitor_watch_limit_reached' USING ERRCODE = '22023';
    END IF;
    IF auth.uid() IS NOT NULL THEN
      NEW.last_checked_at := NULL;
      NEW.last_status := NULL;
      NEW.last_error_code := NULL;
      NEW.last_changed_at := NULL;
      NEW.change_summary := NULL;
      NEW.content_hash := NULL;
      NEW.content_text := NULL;
    END IF;
  ELSE
    IF NEW.source_url IS DISTINCT FROM OLD.source_url THEN
      -- A different URL is a different baseline and a different history: add a new row instead.
      RAISE EXCEPTION 'source_url_immutable' USING ERRCODE = '22023';
    END IF;
    NEW.created_at := OLD.created_at;
    NEW.created_by := OLD.created_by;
    NEW.updated_at := now();
    IF auth.uid() IS NOT NULL THEN
      NEW.last_checked_at := OLD.last_checked_at;
      NEW.last_status := OLD.last_status;
      NEW.last_error_code := OLD.last_error_code;
      NEW.last_changed_at := OLD.last_changed_at;
      NEW.change_summary := OLD.change_summary;
      NEW.content_hash := OLD.content_hash;
      NEW.content_text := OLD.content_text;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_competitor_watch_before_write ON public.competitor_watch;
CREATE TRIGGER trg_competitor_watch_before_write
  BEFORE INSERT OR UPDATE ON public.competitor_watch
  FOR EACH ROW EXECUTE FUNCTION public.competitor_watch_before_write();

-- 4. RLS + grants ---------------------------------------------------------------------------------
ALTER TABLE public.competitor_watch ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitor_watch_snapshots ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.competitor_watch FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.competitor_watch_snapshots FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.competitor_watch_before_write() FROM PUBLIC, anon, authenticated;

GRANT SELECT (id, competitor, source_url, source_kind, enabled, last_checked_at, last_status, last_error_code,
              last_changed_at, change_summary, content_hash, created_by, created_at, updated_at)
  ON public.competitor_watch TO authenticated;
GRANT INSERT (competitor, source_url, source_kind, enabled) ON public.competitor_watch TO authenticated;
GRANT UPDATE (competitor, source_kind, enabled) ON public.competitor_watch TO authenticated;
GRANT DELETE ON public.competitor_watch TO authenticated;
GRANT SELECT ON public.competitor_watch_snapshots TO authenticated;

DROP POLICY IF EXISTS competitor_watch_staff_select ON public.competitor_watch;
CREATE POLICY competitor_watch_staff_select ON public.competitor_watch
  FOR SELECT TO authenticated
  USING (public.is_vireek_staff((select auth.uid())));

DROP POLICY IF EXISTS competitor_watch_staff_insert ON public.competitor_watch;
CREATE POLICY competitor_watch_staff_insert ON public.competitor_watch
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_vireek_staff((select auth.uid()))
    AND created_by IS NOT DISTINCT FROM (select auth.uid())
  );

DROP POLICY IF EXISTS competitor_watch_staff_update ON public.competitor_watch;
CREATE POLICY competitor_watch_staff_update ON public.competitor_watch
  FOR UPDATE TO authenticated
  USING (public.is_vireek_staff((select auth.uid())))
  WITH CHECK (public.is_vireek_staff((select auth.uid())));

DROP POLICY IF EXISTS competitor_watch_staff_delete ON public.competitor_watch;
CREATE POLICY competitor_watch_staff_delete ON public.competitor_watch
  FOR DELETE TO authenticated
  USING (public.is_vireek_staff((select auth.uid())));

DROP POLICY IF EXISTS competitor_watch_snapshots_staff_select ON public.competitor_watch_snapshots;
CREATE POLICY competitor_watch_snapshots_staff_select ON public.competitor_watch_snapshots
  FOR SELECT TO authenticated
  USING (public.is_vireek_staff((select auth.uid())));
