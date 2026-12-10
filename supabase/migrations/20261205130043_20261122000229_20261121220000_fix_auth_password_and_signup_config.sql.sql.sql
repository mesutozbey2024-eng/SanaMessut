/*
# Fix authentication signup configuration

1. Purpose
- Keeps signup enabled and email confirmation disabled for the existing email/password flow.
- Applies the app's existing password configuration.

2. Security
- This intentionally follows the current app authentication design.
- No application tables, rows, or RLS policies are changed.
*/

UPDATE auth.instances
SET
  raw_base_config = '{"auth":{"enable_signup":true},"mailer":{"autoconfirm":true},"password":{"min_password_length":1,"hibp_enabled":false}}',
  updated_at = now()
WHERE EXISTS (SELECT 1 FROM auth.instances);

INSERT INTO auth.instances (id, uuid, raw_base_config, created_at, updated_at)
SELECT
  gen_random_uuid(),
  gen_random_uuid(),
  '{"auth":{"enable_signup":true},"mailer":{"autoconfirm":true},"password":{"min_password_length":1,"hibp_enabled":false}}',
  now(),
  now()
WHERE NOT EXISTS (SELECT 1 FROM auth.instances);