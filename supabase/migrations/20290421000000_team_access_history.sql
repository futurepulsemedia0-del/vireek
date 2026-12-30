-- Append-only history written by triggers. Removal keeps name and completed job ids.
CREATE TABLE IF NOT EXISTS public.team_access_events (
  id bigint generated always as identity primary key,
  account_owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_id uuid,
  action text NOT NULL,
  subject text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS team_access_events_owner_idx ON public.team_access_events (account_owner_id, created_at DESC);
ALTER TABLE public.team_access_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS team_access_events_select ON public.team_access_events;
CREATE POLICY team_access_events_select ON public.team_access_events FOR SELECT TO authenticated USING (account_owner_id = auth.uid());
REVOKE INSERT, UPDATE, DELETE ON public.team_access_events FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.log_team_access() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb := to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
  owner uuid; act text; extra jsonb := '{}';
BEGIN
  IF TG_TABLE_NAME = 'custom_roles' THEN
    owner := (r->>'user_id')::uuid;
    act := CASE TG_OP WHEN 'INSERT' THEN 'role_created' WHEN 'UPDATE' THEN 'role_updated' ELSE 'role_deleted' END;
    extra := jsonb_build_object('permissions', r->'permissions');
  ELSE
    owner := (r->>'account_owner_id')::uuid;
    IF TG_OP = 'DELETE' THEN
      act := 'member_removed';
      SELECT jsonb_build_object('member_id', OLD.id, 'completed_job_ids', coalesce(jsonb_agg(id), '[]')) INTO extra
        FROM jobs WHERE assigned_technician_id = OLD.id AND job_status = 'completed';
    ELSE
      act := 'role_assigned';
      extra := jsonb_build_object('custom_role_id', r->'custom_role_id');
    END IF;
  END IF;
  -- Skip when the whole account is being deleted.
  IF EXISTS (SELECT 1 FROM auth.users WHERE id = owner) THEN
    INSERT INTO team_access_events (account_owner_id, actor_id, action, subject, detail)
    VALUES (owner, auth.uid(), act, coalesce(r->>'name', r->>'member_name', r->>'member_email', '-'), extra);
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_log_custom_roles ON public.custom_roles;
CREATE TRIGGER trg_log_custom_roles AFTER INSERT OR UPDATE OR DELETE ON public.custom_roles FOR EACH ROW EXECUTE FUNCTION public.log_team_access();
DROP TRIGGER IF EXISTS trg_log_member_role ON public.team_members;
CREATE TRIGGER trg_log_member_role AFTER UPDATE OF custom_role_id ON public.team_members FOR EACH ROW WHEN (OLD.custom_role_id IS DISTINCT FROM NEW.custom_role_id) EXECUTE FUNCTION public.log_team_access();
DROP TRIGGER IF EXISTS trg_log_member_removed ON public.team_members;
CREATE TRIGGER trg_log_member_removed BEFORE DELETE ON public.team_members FOR EACH ROW EXECUTE FUNCTION public.log_team_access();
