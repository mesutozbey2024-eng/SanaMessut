/*
# Allow public read for AI-generated word images

1. Security changes
- Adds public SELECT access only for objects under `word-images/ai/`.
- No public write, update, or delete access is added.
*/

DROP POLICY IF EXISTS "word_images_select_ai_public" ON storage.objects;
CREATE POLICY "word_images_select_ai_public" ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'word-images' AND (storage.foldername(name))[1] = 'ai');