/*
# Fix auto-confirm trigger to set both confirmation timestamps

1. Purpose
- Ensures new email/password accounts are fully confirmed immediately.

2. Security
- The SECURITY DEFINER function only modifies confirmation timestamp columns.
- The later revoke migration removes direct API execution access.
*/

DROP FUNCTION IF EXISTS public.auto_confirm_email() CASCADE;
DROP TRIGGER IF EXISTS auto_confirm_email_trigger ON auth.users;

CREATE OR REPLACE FUNCTION public.auto_confirm_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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