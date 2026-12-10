/*
# Add per-game mastery and spaced-repetition fields

1. New columns on `words`
- `game_progress`: JSON object keyed by game id; stores whether each game was attempted and mastered for this word.
- `review_count`: number of completed spaced-repetition reviews.
- `learned_at`: timestamp when the word most recently became learned.

2. Data safety
- Existing words keep their current values and receive empty per-game progress.
- No existing columns or rows are removed.

3. Security
- Existing authenticated owner policies and grants on `words` continue to protect these columns.
*/

ALTER TABLE words ADD COLUMN IF NOT EXISTS game_progress jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE words ADD COLUMN IF NOT EXISTS review_count integer NOT NULL DEFAULT 0 CHECK (review_count >= 0);
ALTER TABLE words ADD COLUMN IF NOT EXISTS learned_at timestamptz;
