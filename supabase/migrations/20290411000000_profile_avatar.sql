/*
  # Profile photo (avatar)

  Adds profiles.avatar_url and a dedicated public `avatars` bucket.

  Design
  - Objects live at  <auth.uid()>/avatar-<epoch>.webp|jpg  (first folder = owner, same layout the
    delete-account storage sweep already relies on, so a deleted account's photo is erased too).
  - The browser re-encodes every photo to a 256x256 WebP/JPEG before upload (strips EXIF/GPS), so the bucket only
    accepts those two types and a hard 1 MB cap. Raw uploads of other types are rejected server-side.
  - Bucket is public so the <img> URL works without signed-URL round trips. There is deliberately NO anon/public
    SELECT policy on storage.objects: public buckets serve object URLs without one, and omitting it means nobody
    can LIST the bucket and enumerate user ids.
  - Writes are limited to the caller's own folder. No UPDATE policy: a new photo is a new object (cache-safe URL).
  - profiles.avatar_url may only point at the caller's own folder in this bucket (CHECK constraint), so the column
    cannot be used to hotlink arbitrary external images. The column is NOT in guard_profile_privileged_columns(),
    so the existing "update_own_profile" policy lets users change it.

  Apply order: after 20290410000000_voicemail_inbox.sql. Safe to re-run.
  NOT EXECUTED in authoring: run on a staging copy first.
*/

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_avatar_url_own_folder') THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_avatar_url_own_folder
      CHECK (
        avatar_url IS NULL
        OR (
          char_length(avatar_url) <= 2048
          AND avatar_url LIKE 'https://%/storage/v1/object/public/avatars/' || id::text || '/%'
        )
      );
  END IF;
END $$;

COMMENT ON COLUMN public.profiles.avatar_url IS
  'Public URL of the user''s profile photo in the avatars bucket (own folder only). NULL = initials fallback.';

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('avatars', 'avatars', true, 1048576, ARRAY['image/webp', 'image/jpeg'])
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "avatars_select_own" ON storage.objects;
CREATE POLICY "avatars_select_own"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatars_insert_own" ON storage.objects;
CREATE POLICY "avatars_insert_own"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatars_delete_own" ON storage.objects;
CREATE POLICY "avatars_delete_own"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
