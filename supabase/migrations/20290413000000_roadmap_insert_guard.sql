-- A signed-in user may only suggest an idea. Status, vote count and admin note stay server-controlled.
-- Rollback: recreate the policy with WITH CHECK (submitted_by = auth.uid()).
DROP POLICY IF EXISTS "insert_own_roadmap_items" ON public.roadmap_items;
CREATE POLICY "insert_own_roadmap_items" ON public.roadmap_items FOR INSERT TO authenticated
  WITH CHECK (
    submitted_by = auth.uid()
    AND status = 'under_review'
    AND votes_count = 0
    AND admin_note IS NULL
    AND char_length(btrim(title)) BETWEEN 1 AND 120
    AND char_length(description) <= 600
  );
