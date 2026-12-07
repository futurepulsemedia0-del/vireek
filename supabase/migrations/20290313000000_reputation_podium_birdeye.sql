/*
  # Reputation: Podium + Birdeye review sources

  Widens the `platform` CHECK on review_connections and reviews to accept
  'podium' and 'birdeye', and adds reviews.origin_site (the site an aggregated
  review originally lives on, e.g. 'google'; NULL for direct connections).

  Safe to re-run: old platform CHECKs are found by definition (not by guessed
  name), dropped only if they lack 'podium', and the new named constraints are
  added only if missing. Existing rows are untouched. RLS is unchanged
  (account members SELECT; all writes via service-role edge functions).

  Rollback (only valid while no podium/birdeye rows exist; delete them first):
    ALTER TABLE review_connections DROP CONSTRAINT review_connections_platform_v2;
    ALTER TABLE reviews            DROP CONSTRAINT reviews_platform_v2;
    ALTER TABLE review_connections ADD CONSTRAINT review_connections_platform_check
      CHECK (platform IN ('google','yelp','facebook'));
    ALTER TABLE reviews ADD CONSTRAINT reviews_platform_check
      CHECK (platform IN ('google','yelp','facebook'));
    ALTER TABLE reviews DROP COLUMN IF EXISTS origin_site;
*/

DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT con.conrelid::regclass AS tbl, con.conname
    FROM pg_constraint con
    WHERE con.contype = 'c'
      AND con.conrelid IN ('public.review_connections'::regclass, 'public.reviews'::regclass)
      AND pg_get_constraintdef(con.oid) ILIKE '%platform%'
      AND pg_get_constraintdef(con.oid) ILIKE '%yelp%'
      AND pg_get_constraintdef(con.oid) NOT ILIKE '%podium%'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', c.tbl, c.conname);
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'review_connections_platform_v2' AND conrelid = 'public.review_connections'::regclass) THEN
    ALTER TABLE public.review_connections
      ADD CONSTRAINT review_connections_platform_v2
      CHECK (platform IN ('google', 'yelp', 'facebook', 'podium', 'birdeye'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reviews_platform_v2' AND conrelid = 'public.reviews'::regclass) THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT reviews_platform_v2
      CHECK (platform IN ('google', 'yelp', 'facebook', 'podium', 'birdeye'));
  END IF;
END $$;

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS origin_site text
  CHECK (origin_site IS NULL OR char_length(origin_site) <= 40);
