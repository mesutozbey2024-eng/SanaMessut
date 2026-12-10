/*
# Revoke unused anonymous access to vocabulary tables

1. Security change
- Removes anonymous SELECT, INSERT, UPDATE, and DELETE privileges from `categories`, `subcategories`, and `words`.

2. Existing behavior
- Signed-in users retain the existing owner-scoped access policies.
- No rows, columns, tables, or policies are deleted.
*/

REVOKE SELECT, INSERT, UPDATE, DELETE ON categories FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON subcategories FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON words FROM anon;