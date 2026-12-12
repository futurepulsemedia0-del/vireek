-- Voicemail inbox: one paginated feed over calls (+ the PBX voicemail row, when there is one), and ONE place that
-- marks a voicemail as listened (previously calls.voicemail_listened_at and pbx_voicemails.listened_at diverged).
-- Additive and idempotent: no existing table, column or policy is changed.

-- 1. Feed. SECURITY INVOKER: the caller's existing RLS on calls / pbx_calls / pbx_voicemails applies unchanged.
CREATE OR REPLACE FUNCTION public.list_voicemails(
  p_unheard_only boolean DEFAULT false,
  p_limit integer DEFAULT 25,
  p_before timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL
) RETURNS TABLE (
  id uuid, caller_name text, caller_phone text, call_datetime timestamptz, duration_seconds integer,
  listened_at timestamptz, is_emergency boolean, pbx_voicemail_id uuid
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT c.id, c.caller_name, c.caller_phone, c.call_datetime, c.duration_seconds,
         COALESCE(c.voicemail_listened_at, v.listened_at), c.is_emergency, v.id
  FROM calls c
  LEFT JOIN LATERAL (
    SELECT pv.id, pv.listened_at
    FROM pbx_calls pc
    JOIN pbx_voicemails pv ON pv.call_id = pc.id AND pv.deleted_at IS NULL
    WHERE pc.calls_id = c.id
    ORDER BY pv.created_at DESC
    LIMIT 1
  ) v ON true
  WHERE c.is_voicemail
    AND (NOT COALESCE(p_unheard_only, false) OR COALESCE(c.voicemail_listened_at, v.listened_at) IS NULL)
    AND (p_before IS NULL
         OR (c.call_datetime, c.id) < (p_before, COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
  ORDER BY c.call_datetime DESC, c.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100);
$$;

REVOKE ALL ON FUNCTION public.list_voicemails(boolean, integer, timestamptz, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_voicemails(boolean, integer, timestamptz, uuid) TO authenticated;

-- 2. Single source of truth for "listened". SECURITY DEFINER only because pbx_voicemails is not writable by
-- authenticated; authorisation is re-checked inside (tenant + pbx_can_access_voicemail for the PBX row).
CREATE OR REPLACE FUNCTION public.voicemail_mark_listened(p_calls_id uuid)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_owner uuid := public.get_account_owner_id();
  v_now timestamptz := now();
  v_at timestamptz;
BEGIN
  IF auth.uid() IS NULL OR v_owner IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000';
  END IF;

  UPDATE calls
     SET voicemail_listened_at = COALESCE(voicemail_listened_at, v_now)
   WHERE id = p_calls_id AND user_id = v_owner AND is_voicemail
  RETURNING voicemail_listened_at INTO v_at;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Voicemail not found' USING ERRCODE = '02000';
  END IF;

  UPDATE pbx_voicemails pv
     SET listened_at = COALESCE(pv.listened_at, v_now),
         listened_by = COALESCE(pv.listened_by, auth.uid())
   WHERE pv.account_owner_id = v_owner
     AND pv.deleted_at IS NULL
     AND public.pbx_can_access_voicemail(pv.id)
     AND pv.call_id IN (SELECT pc.id FROM pbx_calls pc WHERE pc.calls_id = p_calls_id AND pc.account_owner_id = v_owner);

  RETURN v_at;
END $$;

REVOKE ALL ON FUNCTION public.voicemail_mark_listened(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.voicemail_mark_listened(uuid) TO authenticated;

-- Rollback: DROP FUNCTION IF EXISTS public.voicemail_mark_listened(uuid);
--           DROP FUNCTION IF EXISTS public.list_voicemails(boolean, integer, timestamptz, uuid);
