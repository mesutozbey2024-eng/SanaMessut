/*
# Restrict word image sources to supported free options

1. Modified table
- `words`: keeps the image source check aligned with the supported application values.

2. Data safety
- No rows or columns are removed or changed.

3. Security
- Existing authenticated owner policies and grants remain unchanged.
*/

ALTER TABLE words DROP CONSTRAINT IF EXISTS words_image_source_check;
ALTER TABLE words ADD CONSTRAINT words_image_source_check CHECK (
  image_source IS NULL OR image_source IN (
    'upload', 'link', 'ai', 'search', 'twemoji', 'openmoji', 'wikimedia', 'google_ai_mode'
  )
);