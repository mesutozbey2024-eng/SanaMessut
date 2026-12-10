/*
# Add Google AI image source support

1. Modified table
- `words`: expands the allowed `image_source` values for supported image providers.

2. Data safety
- No rows or columns are removed or changed.

3. Security
- Existing authenticated owner policies and grants remain unchanged.
*/

ALTER TABLE words DROP CONSTRAINT IF EXISTS words_image_source_check;

ALTER TABLE words ADD CONSTRAINT words_image_source_check CHECK (
  image_source IS NULL OR image_source = ANY (ARRAY[
    'upload', 'link', 'ai', 'search', 'twemoji', 'openmoji',
    'wikimedia', 'pixabay', 'pexels', 'unsplash',
    'google_ai_mode', 'gemini'
  ]::text[])
);