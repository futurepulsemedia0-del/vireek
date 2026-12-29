BEGIN;
CREATE OR REPLACE FUNCTION public.project_closeout_enforce_order()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- The EXISTS on install_projects lets a project deletion cascade.
    IF OLD.item_key = 'signature'
       AND EXISTS (SELECT 1 FROM install_projects WHERE id = OLD.project_id)
       AND EXISTS (SELECT 1 FROM project_closeout_items WHERE project_id = OLD.project_id AND item_key = 'invoice') THEN
      RAISE EXCEPTION 'Remove the final invoice step first.';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.item_key = 'signature' AND EXISTS (
    SELECT 1 FROM install_punch_items
    WHERE project_id = NEW.project_id AND user_id = public.get_account_owner_id() AND status <> 'closed') THEN
    RAISE EXCEPTION 'Close all punch items before the customer signature.';
  END IF;
  IF NEW.item_key = 'invoice' AND NOT EXISTS (
    SELECT 1 FROM project_closeout_items WHERE project_id = NEW.project_id AND item_key = 'signature') THEN
    RAISE EXCEPTION 'The customer signature is required before the final invoice.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS project_closeout_order ON public.project_closeout_items;
CREATE TRIGGER project_closeout_order BEFORE INSERT OR UPDATE OR DELETE ON public.project_closeout_items
  FOR EACH ROW EXECUTE FUNCTION public.project_closeout_enforce_order();
COMMIT;
