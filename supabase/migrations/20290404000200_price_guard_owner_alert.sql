-- Tells the account owner when the live price guard catches a wrong price. One notification per hour at most,
-- so a bad Price Book cannot flood the bell. Rollback: DROP TRIGGER price_guard_events_notify ON public.price_guard_events;
-- DROP FUNCTION public.price_guard_notify();

CREATE OR REPLACE FUNCTION public.price_guard_notify() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('price_guard_notify:' || NEW.user_id::text, 0));
  IF NOT EXISTS (
    SELECT 1 FROM public.notifications
     WHERE user_id = NEW.user_id AND type = 'system'
       AND action_url = '/dashboard/price-accuracy' AND created_at > now() - interval '1 hour'
  ) THEN
    INSERT INTO public.notifications (user_id, type, title, message, action_url)
    VALUES (
      NEW.user_id, 'system', 'Wrong price caught on a call',
      'The voice assistant said a price that is not in your Price Book. Review it on the Price Accuracy page.',
      '/dashboard/price-accuracy'
    );
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.price_guard_notify() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS price_guard_events_notify ON public.price_guard_events;
CREATE TRIGGER price_guard_events_notify AFTER INSERT ON public.price_guard_events
  FOR EACH ROW EXECUTE FUNCTION public.price_guard_notify();
