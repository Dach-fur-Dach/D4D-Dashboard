-- Hand-written: what Drizzle cannot express. Source of intent: docs/DATABASE.md.

-- 1. Extension for exclusion constraints. Lives in "extensions" (Supabase's own schema) so its helper
--    functions are not exposed as RPC in "public".
CREATE SCHEMA IF NOT EXISTS extensions;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;--> statement-breakpoint

-- 2. updated_at is maintained by the database, so no code path can forget it.
CREATE FUNCTION public.set_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER kunde_set_updated_at BEFORE UPDATE ON public.kunde FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER projekt_set_updated_at BEFORE UPDATE ON public.projekt FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER projekt_intern_set_updated_at BEFORE UPDATE ON public.projekt_intern FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER wohnung_set_updated_at BEFORE UPDATE ON public.wohnung FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER zaehler_set_updated_at BEFORE UPDATE ON public.zaehler FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER stromvertrag_set_updated_at BEFORE UPDATE ON public.stromvertrag FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint

-- 3. A Kunde may only be linked to a login whose profile role is kunde, and that role cannot be changed away while linked.
CREATE FUNCTION public.kunde_user_must_have_kunde_role() RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.profile p WHERE p.user_id = NEW.user_id AND p.role = 'kunde'
  ) THEN
    RAISE EXCEPTION 'kunde.user_id must reference a profile with role kunde' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER kunde_user_role_guard BEFORE INSERT OR UPDATE OF user_id ON public.kunde FOR EACH ROW EXECUTE FUNCTION public.kunde_user_must_have_kunde_role();--> statement-breakpoint
CREATE FUNCTION public.profile_role_locked_while_kunde() RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.role <> 'kunde' AND EXISTS (SELECT 1 FROM public.kunde k WHERE k.user_id = OLD.user_id) THEN
    RAISE EXCEPTION 'profile role cannot change while the login is linked to a kunde' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER profile_role_guard BEFORE UPDATE OF role ON public.profile FOR EACH ROW EXECUTE FUNCTION public.profile_role_locked_while_kunde();--> statement-breakpoint

-- 4. No invitation for a Kunde who already has a login.
CREATE FUNCTION public.einladung_kunde_without_login() RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.kunde k WHERE k.id = NEW.kunde_id AND k.user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'kunde already has a login' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER einladung_kunde_guard BEFORE INSERT ON public.einladung FOR EACH ROW EXECUTE FUNCTION public.einladung_kunde_without_login();--> statement-breakpoint

-- 5. audit_log is append-only.
CREATE FUNCTION public.audit_log_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only' USING ERRCODE = 'insufficient_privilege';
END
$$;--> statement-breakpoint
CREATE TRIGGER audit_log_no_change BEFORE UPDATE OR DELETE ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.audit_log_append_only();--> statement-breakpoint
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON public.audit_log FOR EACH STATEMENT EXECUTE FUNCTION public.audit_log_append_only();--> statement-breakpoint

-- 6. Overlap rule. The opclass is schema-qualified because "extensions" is not on every search_path.
-- Contracts without a startdatum are unfinished data and are only held to the one-open-contract index.
ALTER TABLE public.stromvertrag ADD CONSTRAINT stromvertrag_no_overlap
  EXCLUDE USING gist (wohnung_id extensions.gist_uuid_ops WITH =, daterange(startdatum, enddatum, '[]') WITH &&)
  WHERE (startdatum IS NOT NULL);--> statement-breakpoint

-- 7. Deny-all for Supabase's public API roles. Authorization lives in requireRole(); this keeps a leaked anon key from reading anything.
--    RLS is already enabled on every table without policies (0000). Privileges are revoked as a second layer.
--    The IF EXISTS keeps the migration usable on plain Postgres where these roles are absent.
REVOKE ALL ON FUNCTION public.set_updated_at(), public.kunde_user_must_have_kunde_role(), public.profile_role_locked_while_kunde(),
  public.einladung_kunde_without_login(), public.audit_log_append_only() FROM PUBLIC;--> statement-breakpoint
-- Functions created later must not be callable by PUBLIC either. No IN SCHEMA here: Postgres grants EXECUTE to PUBLIC
-- through a global default, which a schema-scoped statement cannot remove.
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;--> statement-breakpoint
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', api_role);
      EXECUTE format('REVOKE USAGE ON SCHEMA public FROM %I', api_role);
    END IF;
  END LOOP;
END
$$;
