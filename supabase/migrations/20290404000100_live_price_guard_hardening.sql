-- Follow-up to 20290404000000_live_price_guard.sql.
-- 1) audit rows were written twice per upsert (a BEFORE INSERT trigger fires before ON CONFLICT turns it into an update);
--    now one AFTER trigger, and only when the mode actually changes.
-- 2) correction cap per call is reserved atomically instead of count-then-send.
-- 3) 90-day retention for detected events.
-- Rollback: DROP FUNCTION public.price_guard_reserve_correction(uuid, text, uuid[]), public.price_guard_purge(integer);
--           re-create the previous BEFORE trigger from the first migration.

DROP TRIGGER IF EXISTS price_guard_settings_audit ON public.price_guard_settings;

CREATE OR REPLACE FUNCTION public.price_guard_touch() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS price_guard_settings_touch ON public.price_guard_settings;
CREATE TRIGGER price_guard_settings_touch BEFORE UPDATE ON public.price_guard_settings
  FOR EACH ROW EXECUTE FUNCTION public.price_guard_touch();

CREATE OR REPLACE FUNCTION public.price_guard_audit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR OLD.mode IS DISTINCT FROM NEW.mode THEN
    INSERT INTO public.audit_log (user_id, actor_id, action, target_table, target_id)
    VALUES (NEW.user_id, auth.uid(), 'price_guard_mode_' || NEW.mode, 'price_guard_settings', NEW.user_id::text);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.price_guard_audit() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER price_guard_settings_audit AFTER INSERT OR UPDATE ON public.price_guard_settings
  FOR EACH ROW EXECUTE FUNCTION public.price_guard_audit();

CREATE OR REPLACE FUNCTION public.price_guard_reserve_correction(p_user uuid, p_call text, p_ids uuid[])
RETURNS boolean LANGUAGE plpgsql SET search_path = public AS $$
DECLARE done integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user::text || ':' || p_call, 0));
  SELECT count(*) INTO done FROM public.price_guard_events
   WHERE user_id = p_user AND vapi_call_id = p_call AND outcome = 'corrected';
  IF done >= 2 THEN RETURN false; END IF;
  UPDATE public.price_guard_events SET outcome = 'corrected'
   WHERE user_id = p_user AND vapi_call_id = p_call AND id = ANY (p_ids) AND outcome = 'detected';
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.price_guard_reserve_correction(uuid, text, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.price_guard_reserve_correction(uuid, text, uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.price_guard_purge(p_keep_days integer DEFAULT 90) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  DELETE FROM public.price_guard_events WHERE created_at < now() - make_interval(days => GREATEST(p_keep_days, 7));
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.price_guard_purge(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.price_guard_purge(integer) TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('vireek-price-guard-purge', '40 3 * * *', $c$select public.price_guard_purge(90)$c$);
  ELSE
    RAISE NOTICE 'pg_cron not installed: run select public.price_guard_purge(90) daily from your external cron';
  END IF;
END $$;
