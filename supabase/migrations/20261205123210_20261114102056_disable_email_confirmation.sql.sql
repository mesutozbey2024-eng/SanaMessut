/*
# Disable email confirmation for signup

1. Purpose
- New accounts can sign up and immediately receive a session without an email-confirmation step.

2. Security
- No table, policy, or grant changes.
- This matches the app's existing email/password flow.
*/

UPDATE auth.instances
SET raw_base_config = jsonb_set(
  raw_base_config::jsonb,
  '{mailer,autoconfirm}',
  'true'
)::text
WHERE true;