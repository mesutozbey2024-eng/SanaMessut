/*
# Add deleted_at column to words table for recycle bin

1. Modified table
- `words`: adds nullable `deleted_at` timestamp for soft deletion.

2. Data safety
- Existing rows receive NULL and remain visible.
- No rows are deleted.

3. Security
- Existing authenticated owner policies already protect this column.
*/

ALTER TABLE words ADD COLUMN IF NOT EXISTS deleted_at timestamptz DEFAULT NULL;