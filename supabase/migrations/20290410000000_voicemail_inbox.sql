/*
  # Voicemail inbox

  Additive. Unifies the two voicemail sources behind permission-aware reads:
    - 'pbx'    : public.pbx_voicemails (audio in private bucket pbx-media, mailbox ACL via pbx_can_access_voicemail)
    - 'legacy' : public.calls rows with is_voicemail = true (Vapi/AI receptionist), excluding rows mirrored from the PBX
                 (external_id 'pbx:<pbx_calls.id>'), so nothing is listed twice.

  Lists never return audio paths or transcript text. Transcript reads are logged through log_sensitive_read.
  Depends on: 20271110000000_business_phone_system.sql, 20281103000000_sensitive_read_access_log.sql,
              20281103000100_sensitive_read_integrations.sql (calls_safe).
  Rollback: supabase/rollbacks/20290410000000_voicemail_inbox.rollback.sql
*/

-- 1. Retention setting ------------------------------------------------------------------------
ALTER TABLE public.pbx_settings
  ADD COLUMN IF NOT EXISTS voicemail_retention_days integer NOT NULL DEFAULT 90
  CHECK (voicemail_retention_days BETWEEN 7 AND 3650);

-- 2. Indexes (keyset pagination + expiry sweep) ------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_pbx_voicemails_inbox
  ON public.pbx_voicemails (account_owner_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_pbx_voicemails_expiry
  ON public.pbx_voicemails (created_at) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_calls_voicemail_inbox
  ON public.calls (user_id, call_datetime DESC, id DESC) WHERE is_voicemail = true;

-- 3. Unified list (SECURITY INVOKER: RLS of the caller applies to both sources) -----------------
CREATE OR REPLACE FUNCTION public.list_voicemail_inbox(
  p_limit integer DEFAULT 30,
  p_before timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_unheard_only boolean DEFAULT false
)
RETURNS TABLE (
  id uuid, source text, caller_phone text, caller_name text, received_at timestamptz,
  duration_seconds integer, listened_at timestamptz, transcript_status text, has_audio boolean
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  WITH merged AS (
    SELECT v.id, 'pbx'::text AS source, v.caller_phone::text AS caller_phone, NULL::text AS caller_name,
           v.created_at AS received_at, v.duration_seconds::integer AS duration_seconds,
           v.listened_at AS listened_at, v.transcript_status::text AS transcript_status,
           (v.storage_path IS NOT NULL) AS has_audio
      FROM public.pbx_voicemails v
     WHERE v.deleted_at IS NULL
       AND v.account_owner_id = public.get_account_owner_id()
    UNION ALL
    SELECT c.id, 'legacy'::text, c.caller_phone::text, c.caller_name::text,
           c.call_datetime, c.duration_seconds::integer,
           c.voicemail_listened_at, NULL::text, NULL::boolean
      FROM public.calls_safe c
     WHERE c.is_voicemail = true
       AND c.user_id = public.get_account_owner_id()
       AND COALESCE(c.external_id, '') NOT LIKE 'pbx:%'
  )
  SELECT m.id, m.source, m.caller_phone, m.caller_name, m.received_at,
         m.duration_seconds, m.listened_at, m.transcript_status, m.has_audio
    FROM merged m
   WHERE (NOT COALESCE(p_unheard_only, false) OR m.listened_at IS NULL)
     AND (p_before IS NULL
          OR (m.received_at, m.id) < (p_before, COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
   ORDER BY m.received_at DESC, m.id DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 100);
$$;

CREATE OR REPLACE FUNCTION public.voicemail_unheard_count()
RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT (
    (SELECT count(*) FROM public.pbx_voicemails v
      WHERE v.deleted_at IS NULL AND v.listened_at IS NULL
        AND v.account_owner_id = public.get_account_owner_id())
    +
    (SELECT count(*) FROM public.calls_safe c
      WHERE c.is_voicemail = true AND c.voicemail_listened_at IS NULL
        AND c.user_id = public.get_account_owner_id()
        AND COALESCE(c.external_id, '') NOT LIKE 'pbx:%')
  )::integer;
$$;

-- 4. Mark heard / unheard (pbx_voicemails has no UPDATE grant for clients) ------------------------
CREATE OR REPLACE FUNCTION public.pbx_set_voicemail_listened(p_id uuid, p_listened boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  IF p_id IS NULL OR NOT public.pbx_can_access_voicemail(p_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF COALESCE(p_listened, false) THEN
    UPDATE public.pbx_voicemails
       SET listened_at = COALESCE(listened_at, now()), listened_by = COALESCE(listened_by, auth.uid())
     WHERE id = p_id;
  ELSE
    UPDATE public.pbx_voicemails SET listened_at = NULL, listened_by = NULL WHERE id = p_id;
  END IF;
END $$;

-- 5. Logged transcript read ------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pbx_read_voicemail_transcript(p_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_uid uuid := auth.uid(); v_acc uuid; v_tr text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '28000'; END IF;
  v_acc := public.get_account_owner_id();
  IF v_acc IS NULL OR p_id IS NULL OR NOT public.pbx_can_access_voicemail(p_id) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  PERFORM public.sr_enforce_bulk_limit(v_acc, v_uid, 1);
  SELECT transcript INTO v_tr FROM public.pbx_voicemails WHERE id = p_id AND account_owner_id = v_acc;
  IF v_tr IS NOT NULL THEN
    PERFORM public.log_sensitive_read(v_acc, 'user', v_uid, NULL, 'transcript', 'view', 'rpc', 'pbx_voicemails', p_id::text);
  END IF;
  RETURN v_tr;
END $$;

-- 6. Retention (service role only; called from pbx-voice action=tick) ----------------------------------
CREATE OR REPLACE FUNCTION public.pbx_expired_voicemails(p_limit integer DEFAULT 50)
RETURNS TABLE (id uuid, storage_path text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT v.id, v.storage_path
    FROM public.pbx_voicemails v
    LEFT JOIN public.pbx_settings s ON s.account_owner_id = v.account_owner_id
   WHERE v.deleted_at IS NULL
     AND v.created_at < now() - make_interval(days => COALESCE(s.voicemail_retention_days, 90))
   ORDER BY v.created_at
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
$$;

CREATE OR REPLACE FUNCTION public.pbx_purge_voicemails(p_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_n integer;
BEGIN
  UPDATE public.pbx_voicemails
     SET deleted_at = now(), storage_path = NULL, transcript = NULL, transcript_status = 'unavailable'
   WHERE id = ANY (p_ids[1:200]) AND deleted_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;

-- 7. Grants ------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.list_voicemail_inbox(integer, timestamptz, uuid, boolean),
  public.voicemail_unheard_count(),
  public.pbx_set_voicemail_listened(uuid, boolean),
  public.pbx_read_voicemail_transcript(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_voicemail_inbox(integer, timestamptz, uuid, boolean),
  public.voicemail_unheard_count(),
  public.pbx_set_voicemail_listened(uuid, boolean),
  public.pbx_read_voicemail_transcript(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.pbx_expired_voicemails(integer), public.pbx_purge_voicemails(uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pbx_expired_voicemails(integer), public.pbx_purge_voicemails(uuid[]) TO service_role;
