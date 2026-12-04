-- The API role d4d_api cannot be granted USAGE on Supabase's auth schema (Supabase owns it), so the two reads the login
-- needs live in SECURITY DEFINER functions owned by the migration role. d4d_api gets EXECUTE on them and nothing on auth.
-- They answer one narrow question each and never return the password hash.

CREATE OR REPLACE FUNCTION "public"."anmelde_login"(p_email text)
RETURNS TABLE (user_id uuid, has_password boolean, role "public"."user_role")
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT u.id, coalesce(u.encrypted_password, '') <> '', p.role
  FROM auth.users u LEFT JOIN public.profile p ON p.user_id = u.id
  WHERE lower(u.email) = lower(p_email)
  ORDER BY (coalesce(u.encrypted_password, '') <> '') DESC, u.id
  LIMIT 1
$$;--> statement-breakpoint

-- The email of a login, but only once it is confirmed: an unconfirmed email never claims a Kunde.
CREATE OR REPLACE FUNCTION "public"."login_confirmed_email"(p_user_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT lower(u.email) FROM auth.users u WHERE u.id = p_user_id AND u.email_confirmed_at IS NOT NULL
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION "public"."anmelde_login"(text) FROM PUBLIC, anon, authenticated, service_role;--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."login_confirmed_email"(uuid) FROM PUBLIC, anon, authenticated, service_role;--> statement-breakpoint

-- d4d_api exists on the real project only; the local and test databases run as the owner.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'd4d_api') THEN
    GRANT EXECUTE ON FUNCTION "public"."anmelde_login"(text) TO d4d_api;
    GRANT EXECUTE ON FUNCTION "public"."login_confirmed_email"(uuid) TO d4d_api;
  ELSE
    RAISE NOTICE 'role d4d_api does not exist: grant EXECUTE on both functions to it once it does (docs/RUNBOOK.md 7.1a)';
  END IF;
END $$;
