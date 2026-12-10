/*
# Allow AI-generated image source

1. Modified table
- `public.words`: permits the `ai_generated` image source value used by the image-generation flow.

2. Security
- Existing authenticated owner policies and grants remain unchanged.
- No rows or columns are removed.
*/

ALTER TABLE public.words DROP CONSTRAINT IF EXISTS words_image_source_check;

ALTER TABLE public.words
  ADD CONSTRAINT words_image_source_check CHECK (
    image_source IS NULL OR image_source IN (
      'upload', 'link', 'ai', 'ai_generated', 'search', 'twemoji', 'openmoji', 'wikimedia', 'google_ai_mode'
    )
  );