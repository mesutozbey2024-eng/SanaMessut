/*
# Add per-game mastery and spaced-repetition fields

1. Modified table
- `words.game_progress`: JSON object keyed by game id.
- `words.review_count`: number of completed reviews.
- `words.learned_at`: timestamp when the word most recently became learned.

2. Data safety
- Existing words receive empty progress and zero reviews.
- No existing columns or rows are removed.

3. Security
- Existing authenticated owner policies and grants continue to protect these columns.
*/

ALTER TABLE words ADD COLUMN IF NOT EXISTS game_progress jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE words ADD COLUMN IF NOT EXISTS review_count integer NOT NULL DEFAULT 0 CHECK (review_count >= 0);
ALTER TABLE words ADD COLUMN IF NOT EXISTS learned_at timestamptz;