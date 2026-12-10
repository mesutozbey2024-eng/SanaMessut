/*
# Add manual learning status flag to words

1. Modified table
- `words`: new column `learning_status_manual` (boolean, not null, default false).

2. Purpose
- Records when a user chooses a learning status by hand.
- Existing rows receive false and keep their current status.

3. Security
- Existing authenticated owner policies and grants continue to cover this column.
*/

ALTER TABLE words ADD COLUMN IF NOT EXISTS learning_status_manual boolean NOT NULL DEFAULT false;