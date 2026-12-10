/*
# Consolidate auth auto-confirm setup

1. Purpose
- Enables email/password signup without an email-confirmation step, matching the application flow.

2. Changes
- Recreates the auto-confirm trigger for new auth users.
- Enables signup and autoconfirm in auth.instances when available.
- Revokes direct API execution access to the trigger function.

3. Security
- The SECURITY DEFINER function only sets email confirmation timestamps and is callable only by the database trigger.
- No application table policies are changed.
*/

DROP TRIGGER IF EXISTS auto_confirm_email_trigger ON auth.users;
DROP FUNCTION IF EXISTS public.auto_confirm_email() CASCADE;

CREATE OR REPLACE FUNCTION public.auto_confirm_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
BEGIN
  IF NEW.email_confirmed_at IS NULL THEN
    NEW.email_confirmed_at := now();
  END IF;
  IF NEW.confirmed_at IS NULL THEN
    NEW.confirmed_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER auto_confirm_email_trigger
BEFORE INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.auto_confirm_email();

INSERT INTO auth.instances (id, uuid, raw_base_config, created_at, updated_at)
SELECT
  gen_random_uuid(),
  gen_random_uuid(),
  '{"auth":{"enable_signup":true},"mailer":{"autoconfirm":true}}',
  now(),
  now()
WHERE NOT EXISTS (SELECT 1 FROM auth.instances);

UPDATE auth.instances
SET raw_base_config = jsonb_set(
  jsonb_set(
    COALESCE(raw_base_config::jsonb, '{}'::jsonb),
    '{auth,enable_signup}',
    'true'
  ),
  '{mailer,autoconfirm}',
  'true'
)::text,
updated_at = now()
WHERE EXISTS (SELECT 1 FROM auth.instances);

REVOKE EXECUTE ON FUNCTION public.auto_confirm_email() FROM PUBLIC, anon, authenticated;