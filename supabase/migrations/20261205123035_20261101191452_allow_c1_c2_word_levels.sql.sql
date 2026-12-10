/*
# Allow C1 and C2 word levels

1. Modified table
- `words`: expands the allowed `level` values from A1-B2 to A1-C2.

2. Data safety
- No rows or columns are removed or changed.
*/

ALTER TABLE words DROP CONSTRAINT IF EXISTS words_level_check;
ALTER TABLE words ADD CONSTRAINT words_level_check CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2'));