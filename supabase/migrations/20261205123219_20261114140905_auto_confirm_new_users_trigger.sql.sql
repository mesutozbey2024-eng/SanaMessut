/*
# Auto-confirm email for new users

1. Purpose
- Creates the existing app trigger that confirms new email/password accounts immediately.

2. Security
- The trigger function only changes confirmation timestamps and is not callable by the API after the later revoke migration.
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
  RETURN NEW;
END;
$$;

CREATE TRIGGER auto_confirm_email_trigger
BEFORE INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.auto_confirm_email();