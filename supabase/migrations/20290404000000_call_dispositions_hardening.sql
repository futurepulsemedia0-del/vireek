/*
  # Call dispositions: hardening (integrity, authz, audit, atomic AI tagging)

  Extends 20271021000000_call_dispositions.sql. Nothing is dropped; every function keeps its
  signature and its public contract (set_call_disposition still returns
  { disposition, task_created }; it now also returns task_updated, an additive key).

  ## What this fixes (each item reproduced against the previous migration before the fix)
  1. Forged AI provenance: any account member could INSERT/UPDATE a row with source = 'ai'
     (exempt from the follow-up rule) and write ai_outcome / ai_confidence (feeds the
     "staff agreed with AI" metric). Now, for client roles (authenticated, anon) the trigger
     forces source = 'staff', keeps ai_outcome / ai_confidence from the existing row (NULL on
     insert) and stamps set_by = auth.uid().
  2. The follow-up rule could be bypassed by UPDATE ... SET follow_up_task_id = NULL (the
     update trigger only fired on outcome / source / note). The update trigger now fires on
     every UPDATE. Server-side changes that do not touch outcome / source (the
     ON DELETE SET NULL of a deleted task) are still never blocked.
  3. Two simultaneous first-time taggers of one call could both create a task:
     SELECT ... FOR UPDATE does not lock a row that does not exist yet. A transaction-level
     advisory lock keyed on the call id now serialises them.
  4. Changing the outcome with a new task title created a second task and orphaned the first.
     An open linked task is now edited in place; a new task is created only when there is no
     open, editable linked task.
  5. p_task validation: priority whitelist, description cap (tasks CHECK = 4000), due_at /
     assigned_to cast errors mapped to invalid_follow_up, assigned_to must be the account owner
     or an active team member of the same account, assigned_to_name capped.
  6. No audit trail: set / delete now write to audit_log through log_audit_event()
     (5-argument form with the cross-tenant guard from 20271215090000). Metadata holds the
     outcome and ids only, never the note.
  7. AI auto-tag was two statements from the edge function (row, then task, then link): a
     failure left a no_answer row without its call-back task. auto_tag_call_disposition()
     does it in one transaction, task first, and is executable by service_role only.

  Requires: 20271021000000_call_dispositions.sql, 20270501000000_tasks.sql,
  20260925000000_team_invite_tokens.sql (team_members.user_id), 20271215090000_audit_log_cross_tenant_guard.sql.

  Rollback: re-apply the function bodies from 20271021000000_call_dispositions.sql
  (CREATE OR REPLACE), drop trigger_call_dispositions_after_delete and the two new functions
  (call_disposition_is_account_member, auto_tag_call_disposition). No data is changed.
*/

-- ---------------------------------------------------------------------------
-- Account membership check used to validate the follow-up assignee.
-- SECURITY DEFINER only to read team_members regardless of the caller's role; it can only
-- answer for the caller's OWN account (get_account_owner_id()), so it is not a lookup oracle.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.call_disposition_is_account_member(p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_user IS NOT NULL
    AND public.get_account_owner_id() IS NOT NULL
    AND (
      p_user = public.get_account_owner_id()
      OR EXISTS (
        SELECT 1
        FROM public.team_members m
        WHERE m.account_owner_id = public.get_account_owner_id()
          AND m.user_id = p_user
          AND m.invite_status IN ('active', 'accepted')
      )
    );
$$;

REVOKE ALL ON FUNCTION public.call_disposition_is_account_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.call_disposition_is_account_member(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Integrity trigger (replaces the body; same name, same trigger functions)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.call_dispositions_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_client boolean := current_user IN ('authenticated', 'anon');
BEGIN
  NEW.note := NULLIF(btrim(COALESCE(NEW.note, '')), '');

  IF TG_OP = 'UPDATE' THEN
    NEW.user_id := OLD.user_id;
    NEW.call_id := OLD.call_id;
    NEW.created_at := OLD.created_at;
    NEW.updated_at := now();
  END IF;

  -- A client can never claim AI provenance or rewrite what the AI said.
  IF v_client THEN
    NEW.source := 'staff';
    NEW.set_by := auth.uid();
    IF TG_OP = 'INSERT' THEN
      NEW.ai_outcome := NULL;
      NEW.ai_confidence := NULL;
    ELSE
      NEW.ai_outcome := OLD.ai_outcome;
      NEW.ai_confidence := OLD.ai_confidence;
    END IF;
  END IF;

  -- Follow-up rule. Enforced for: every insert, every client write, and any server-side
  -- change of outcome / source. Not enforced for a server-side update that touches neither
  -- (ON DELETE SET NULL of the linked task must never block deleting that task).
  IF NEW.source = 'staff'
     AND public.call_disposition_requires_follow_up(NEW.outcome)
     AND NEW.follow_up_task_id IS NULL
     AND (
       TG_OP = 'INSERT'
       OR v_client
       OR NEW.outcome IS DISTINCT FROM OLD.outcome
       OR NEW.source IS DISTINCT FROM OLD.source
     ) THEN
    RAISE EXCEPTION 'follow_up_required' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_call_dispositions_before_update ON public.call_dispositions;
CREATE TRIGGER trigger_call_dispositions_before_update
  BEFORE UPDATE ON public.call_dispositions
  FOR EACH ROW
  EXECUTE FUNCTION public.call_dispositions_before_write();

-- ---------------------------------------------------------------------------
-- Audit of direct deletes (cascades from calls / profiles are skipped: trigger depth > 1)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.call_dispositions_after_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() > 1 OR auth.uid() IS NULL THEN
    RETURN OLD;
  END IF;
  PERFORM public.log_audit_event(
    OLD.user_id, 'call_disposition.deleted', 'call_dispositions', OLD.id::text,
    jsonb_build_object('call_id', OLD.call_id, 'outcome', OLD.outcome, 'source', OLD.source)
  );
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.call_dispositions_after_delete() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trigger_call_dispositions_after_delete ON public.call_dispositions;
CREATE TRIGGER trigger_call_dispositions_after_delete
  AFTER DELETE ON public.call_dispositions
  FOR EACH ROW
  EXECUTE FUNCTION public.call_dispositions_after_delete();

-- ---------------------------------------------------------------------------
-- set_call_disposition(): same signature and error vocabulary, hardened.
-- Errors: not_authenticated, invalid_outcome, note_too_long, call_not_found,
--         invalid_follow_up, follow_up_required.
-- Returns { disposition, task_created, task_updated }.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_call_disposition(
  p_call_id uuid,
  p_outcome text,
  p_note text DEFAULT NULL,
  p_task jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_call public.calls;
  v_existing public.call_dispositions;
  v_row public.call_dispositions;
  v_note text;
  v_task_id uuid;
  v_created boolean := false;
  v_updated boolean := false;
  v_title text;
  v_desc text;
  v_priority text;
  v_due timestamptz;
  v_assignee uuid;
  v_assignee_name text;
  v_open_title text;
  v_rows integer;
  v_lead_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF p_outcome IS NULL OR NOT public.call_disposition_valid_outcome(p_outcome) THEN
    RAISE EXCEPTION 'invalid_outcome' USING ERRCODE = '22023';
  END IF;

  v_note := NULLIF(btrim(COALESCE(p_note, '')), '');
  IF v_note IS NOT NULL AND char_length(v_note) > 2000 THEN
    RAISE EXCEPTION 'note_too_long' USING ERRCODE = '22023';
  END IF;

  -- Visible only if the call belongs to the caller's account (calls RLS).
  SELECT * INTO v_call FROM public.calls WHERE id = p_call_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'call_not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Serialise concurrent taggers of the same call, including the very first tag
  -- (a row lock cannot protect a row that does not exist yet).
  PERFORM pg_advisory_xact_lock(hashtextextended('call_disposition:' || p_call_id::text, 0));

  SELECT * INTO v_existing FROM public.call_dispositions WHERE call_id = p_call_id FOR UPDATE;
  v_task_id := v_existing.follow_up_task_id;

  IF p_task IS NOT NULL THEN
    IF jsonb_typeof(p_task) <> 'object' THEN
      RAISE EXCEPTION 'invalid_follow_up' USING ERRCODE = '22023';
    END IF;

    v_title := btrim(COALESCE(p_task ->> 'title', ''));
    IF char_length(v_title) NOT BETWEEN 1 AND 200 THEN
      RAISE EXCEPTION 'invalid_follow_up' USING ERRCODE = '22023';
    END IF;

    v_desc := NULLIF(btrim(COALESCE(p_task ->> 'description', '')), '');
    IF v_desc IS NOT NULL AND char_length(v_desc) > 4000 THEN
      RAISE EXCEPTION 'invalid_follow_up' USING ERRCODE = '22023';
    END IF;

    v_priority := COALESCE(NULLIF(p_task ->> 'priority', ''), 'normal');
    IF v_priority NOT IN ('low', 'normal', 'high', 'urgent') THEN
      RAISE EXCEPTION 'invalid_follow_up' USING ERRCODE = '22023';
    END IF;

    BEGIN
      v_due := NULLIF(p_task ->> 'due_at', '')::timestamptz;
      v_assignee := NULLIF(p_task ->> 'assigned_to', '')::uuid;
    EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow OR invalid_text_representation THEN
      RAISE EXCEPTION 'invalid_follow_up' USING ERRCODE = '22023';
    END;

    IF v_assignee IS NOT NULL AND NOT public.call_disposition_is_account_member(v_assignee) THEN
      RAISE EXCEPTION 'invalid_follow_up' USING ERRCODE = '22023';
    END IF;
    v_assignee_name := CASE
      WHEN v_assignee IS NULL THEN NULL
      ELSE left(NULLIF(btrim(COALESCE(p_task ->> 'assigned_to_name', '')), ''), 200)
    END;

    IF v_task_id IS NOT NULL THEN
      -- FOUND is false when the task is done, deleted, or not visible to the caller.
      SELECT t.title INTO v_open_title
      FROM public.tasks t
      WHERE t.id = v_task_id AND t.status <> 'done';

      IF FOUND THEN
        -- Same title = idempotent double submit: leave the task (and any edits made to it) alone.
        IF v_open_title <> v_title THEN
          UPDATE public.tasks
          SET title = v_title,
              description = v_desc,
              priority = v_priority,
              due_at = v_due,
              assigned_to = v_assignee,
              assigned_to_name = v_assignee_name
          WHERE id = v_task_id;
          GET DIAGNOSTICS v_rows = ROW_COUNT;
          IF v_rows = 1 THEN
            v_updated := true;
          ELSE
            v_task_id := NULL; -- not editable by this caller: fall through to a new task
          END IF;
        END IF;
      ELSE
        v_task_id := NULL;
      END IF;
    END IF;

    IF v_task_id IS NULL THEN
      SELECT l.id INTO v_lead_id
      FROM public.leads l
      WHERE l.call_id = p_call_id
      ORDER BY l.created_at DESC
      LIMIT 1;

      INSERT INTO public.tasks (
        title, description, priority, due_at, assigned_to, assigned_to_name, customer_id, lead_id
      )
      VALUES (
        v_title, v_desc, v_priority, v_due, v_assignee, v_assignee_name, v_call.customer_id, v_lead_id
      )
      RETURNING id INTO v_task_id;
      v_created := true;
    END IF;
  ELSIF public.call_disposition_requires_follow_up(p_outcome) AND v_task_id IS NULL THEN
    RAISE EXCEPTION 'follow_up_required' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.call_dispositions (user_id, call_id, outcome, source, note, follow_up_task_id, set_by)
  VALUES (v_call.user_id, p_call_id, p_outcome, 'staff', v_note, v_task_id, auth.uid())
  ON CONFLICT (call_id) DO UPDATE
    SET outcome = EXCLUDED.outcome,
        source = 'staff',
        note = EXCLUDED.note,
        follow_up_task_id = EXCLUDED.follow_up_task_id,
        set_by = EXCLUDED.set_by
  RETURNING * INTO v_row;

  PERFORM public.log_audit_event(
    v_call.user_id, 'call_disposition.set', 'call_dispositions', v_row.id::text,
    jsonb_build_object(
      'call_id', p_call_id,
      'outcome', v_row.outcome,
      'previous_outcome', v_existing.outcome,
      'previous_source', v_existing.source,
      'task_created', v_created,
      'task_updated', v_updated
    )
  );

  RETURN jsonb_build_object('disposition', to_jsonb(v_row), 'task_created', v_created, 'task_updated', v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.set_call_disposition(uuid, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_call_disposition(uuid, text, text, jsonb) TO authenticated;

-- ---------------------------------------------------------------------------
-- auto_tag_call_disposition(): atomic AI tagging. service_role only.
-- Order inside the one transaction: task first, then the disposition row that links it,
-- so a no_answer row can never exist without its call-back task.
-- Returns { tagged: boolean, reason?: text, task_created?: boolean }.
-- A human decision always wins: an existing disposition is never touched.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auto_tag_call_disposition(
  p_call_id uuid,
  p_user_id uuid,
  p_outcome text,
  p_confidence numeric,
  p_task jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_call public.calls;
  v_task_id uuid;
  v_title text;
  v_due timestamptz;
BEGIN
  IF current_user NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('spam', 'booked', 'no_answer') THEN
    RAISE EXCEPTION 'invalid_outcome' USING ERRCODE = '22023';
  END IF;
  IF p_confidence IS NULL OR p_confidence < 0 OR p_confidence > 1 THEN
    RAISE EXCEPTION 'invalid_confidence' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_call FROM public.calls WHERE id = p_call_id AND user_id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('tagged', false, 'reason', 'call_not_found');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('call_disposition:' || p_call_id::text, 0));

  IF EXISTS (SELECT 1 FROM public.call_dispositions WHERE call_id = p_call_id) THEN
    RETURN jsonb_build_object('tagged', false, 'reason', 'already_tagged');
  END IF;

  IF public.call_disposition_requires_follow_up(p_outcome) THEN
    IF p_task IS NULL OR jsonb_typeof(p_task) <> 'object' THEN
      RAISE EXCEPTION 'invalid_follow_up' USING ERRCODE = '22023';
    END IF;
    v_title := btrim(COALESCE(p_task ->> 'title', ''));
    IF char_length(v_title) NOT BETWEEN 1 AND 200 THEN
      RAISE EXCEPTION 'invalid_follow_up' USING ERRCODE = '22023';
    END IF;
    BEGIN
      v_due := NULLIF(p_task ->> 'due_at', '')::timestamptz;
    EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow THEN
      RAISE EXCEPTION 'invalid_follow_up' USING ERRCODE = '22023';
    END;

    INSERT INTO public.tasks (user_id, title, description, priority, due_at, customer_id)
    VALUES (
      p_user_id,
      v_title,
      left(NULLIF(btrim(COALESCE(p_task ->> 'description', '')), ''), 4000),
      'normal',
      v_due,
      v_call.customer_id
    )
    RETURNING id INTO v_task_id;
  END IF;

  INSERT INTO public.call_dispositions (user_id, call_id, outcome, source, ai_outcome, ai_confidence, follow_up_task_id, set_by)
  VALUES (p_user_id, p_call_id, p_outcome, 'ai', p_outcome, p_confidence, v_task_id, NULL);

  RETURN jsonb_build_object('tagged', true, 'task_created', v_task_id IS NOT NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.auto_tag_call_disposition(uuid, uuid, text, numeric, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_tag_call_disposition(uuid, uuid, text, numeric, jsonb) TO service_role;
