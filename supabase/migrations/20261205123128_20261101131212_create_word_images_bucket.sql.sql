/*
# Create word image storage bucket

1. New storage
- Creates public `word-images` bucket with a 5 MB limit and common image types.

2. Security
- Signed-in users can only manage files inside their own user-id folder.
- Public AI images can be enabled by a later migration.
*/

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'word-images',
  'word-images',
  true,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "word_images_select_own" ON storage.objects;
CREATE POLICY "word_images_select_own" ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'word-images' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "word_images_insert_own" ON storage.objects;
CREATE POLICY "word_images_insert_own" ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'word-images' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "word_images_update_own" ON storage.objects;
CREATE POLICY "word_images_update_own" ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'word-images' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'word-images' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "word_images_delete_own" ON storage.objects;
CREATE POLICY "word_images_delete_own" ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'word-images' AND (storage.foldername(name))[1] = auth.uid()::text);