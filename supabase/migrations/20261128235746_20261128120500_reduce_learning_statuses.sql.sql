/*
# Reduce learning statuses to three

1. Status changes
- Existing `learning` values become `not_studied`.
- The words table check constraint now permits only `not_studied`, `learned`, and `review`.

2. Data safety
- No words are deleted or renamed; only the retired status value is normalized.
*/

UPDATE words SET learning_status = 'not_studied' WHERE learning_status = 'learning';
ALTER TABLE words DROP CONSTRAINT IF EXISTS words_learning_status_check;
ALTER TABLE words ADD CONSTRAINT words_learning_status_check CHECK (learning_status IN ('not_studied', 'learned', 'review'));
