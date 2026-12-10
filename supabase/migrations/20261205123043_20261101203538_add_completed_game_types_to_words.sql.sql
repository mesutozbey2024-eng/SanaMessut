/*
# Track completed individual game types per word

1. Modified table
- `words`: new column `completed_game_types` (text array, not null, default empty array).

2. What it stores
- For each word, the list of individual game types in which the word has been answered correctly at least once.
- A word becomes learned automatically only when every individual game type is present in this list.

3. Existing data
- Existing rows receive an empty list. No word, category, user record or learning status is changed.

4. Security
- Existing row-level security and authenticated grants continue to cover this column.
*/

ALTER TABLE words ADD COLUMN IF NOT EXISTS completed_game_types text[] NOT NULL DEFAULT '{}';