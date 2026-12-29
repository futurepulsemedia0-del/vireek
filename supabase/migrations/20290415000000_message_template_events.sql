-- Journey event + language for message templates. Safe to re-run.
ALTER TABLE public.message_templates
  ADD COLUMN IF NOT EXISTS event_key text CHECK (event_key IN (
    'booking_confirm','reminder_24h','reminder_2h','on_the_way','running_late','arrived',
    'quote_sent','invoice_sent','payment_reminder','survey','renewal','missed_call')),
  ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'en' CHECK (language IN ('en','es','fa','ar'));

-- Runs after trg_guard_message_template (name order): these two fields are content too.
CREATE OR REPLACE FUNCTION public.guard_message_template_event()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.event_key, NEW.language) IS DISTINCT FROM (OLD.event_key, OLD.language) THEN
    IF OLD.status = 'archived' THEN
      RAISE EXCEPTION 'Restore this template before editing it.' USING ERRCODE = '55000';
    END IF;
    IF OLD.status IN ('pending_review', 'approved', 'rejected') THEN
      NEW.status := 'draft';
      NEW.review_note := NULL;
      NEW.submitted_at := NULL;
      NEW.reviewed_by := NULL;
      NEW.reviewed_at := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_message_template_event ON public.message_templates;
CREATE TRIGGER trg_message_template_event
  BEFORE UPDATE ON public.message_templates
  FOR EACH ROW EXECUTE FUNCTION public.guard_message_template_event();

-- Rollback: DROP TRIGGER trg_message_template_event ON public.message_templates;
--   DROP FUNCTION public.guard_message_template_event();
--   ALTER TABLE public.message_templates DROP COLUMN event_key, DROP COLUMN language;
