-- Deny-all for Supabase's public API roles. setup.sql gave them full default grants, like a fresh Supabase project.

-- Layer 1: RLS is on for every table, with no policies at all.
SELECT t.eq('rls: every public table has RLS enabled',
  $q$SELECT coalesce(string_agg(relname, ', '), 'none') FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity$q$,
  'none');
SELECT t.eq('rls: no policies exist', $q$SELECT count(*)::text FROM pg_policies WHERE schemaname = 'public'$q$, '0');
SELECT t.eq('rls: 12 tables are covered', $q$SELECT count(*)::text FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND relrowsecurity$q$, '12');

-- Layer 2: privileges are revoked. Read, write and call attempts as each API role.
DO $$
DECLARE
  tbl text;
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOR tbl IN SELECT relname FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' ORDER BY relname LOOP
      PERFORM t.fails(format('%s cannot SELECT %s', api_role, tbl), format('SELECT * FROM public.%I', tbl), 'permission denied', api_role);
      PERFORM t.fails(format('%s cannot DELETE %s', api_role, tbl), format('DELETE FROM public.%I', tbl), 'permission denied', api_role);
    END LOOP;
    PERFORM t.fails(format('%s cannot call public functions', api_role), 'SELECT public.set_updated_at()', 'permission denied', api_role);
    PERFORM t.fails(format('%s cannot call anmelde_login', api_role), $q$SELECT * FROM public.anmelde_login('x@example.test')$q$, 'permission denied', api_role);
    PERFORM t.fails(format('%s cannot call login_confirmed_email', api_role), $q$SELECT public.login_confirmed_email('00000000-0000-0000-0000-000000000000')$q$, 'permission denied', api_role);
  END LOOP;
END $$;

-- The two auth.users functions (migration 0006): not callable by service_role or PUBLIC, and they behave as documented.
SELECT t.fails('service_role cannot call anmelde_login', $q$SELECT * FROM public.anmelde_login('x@example.test')$q$, 'permission denied', 'service_role');
SELECT t.fails('service_role cannot call login_confirmed_email', $q$SELECT public.login_confirmed_email('00000000-0000-0000-0000-000000000000')$q$, 'permission denied', 'service_role');
SELECT t.eq('auth functions: no PUBLIC execute and no default ACL',
  $q$SELECT count(*)::text FROM pg_proc WHERE proname IN ('anmelde_login', 'login_confirmed_email')
     AND (proacl IS NULL OR EXISTS (SELECT 1 FROM aclexplode(proacl) a WHERE a.grantee = 0))$q$,
  '0');
SELECT t.eq('auth functions: anmelde_login returns no hash column',
  $q$SELECT array_to_string(proargnames, ',') FROM pg_proc WHERE oid = 'public.anmelde_login(text)'::regprocedure$q$,
  'p_email,user_id,has_password,role');
SELECT t.eq('auth functions: lookup ignores case and reports whether a password is set',
  $q$INSERT INTO auth.users (id, email, email_confirmed_at, encrypted_password) VALUES
       ('aaaaaaaa-0000-0000-0000-000000000001', 'Fn.One@Example.test', now(), 'hash'),
       ('aaaaaaaa-0000-0000-0000-000000000002', 'fn.two@example.test', NULL, NULL);
     SELECT (SELECT has_password::text FROM public.anmelde_login('FN.ONE@example.test'))
       || ',' || (SELECT has_password::text FROM public.anmelde_login('fn.two@example.test'))
       || ',' || (SELECT count(*)::text FROM public.anmelde_login('nobody@example.test'))$q$,
  'true,false,0');
SELECT t.eq('auth functions: only a confirmed email is returned, lower-cased',
  $q$SELECT coalesce(public.login_confirmed_email('aaaaaaaa-0000-0000-0000-000000000001'), 'null')
       || ',' || coalesce(public.login_confirmed_email('aaaaaaaa-0000-0000-0000-000000000002'), 'null')
       || ',' || coalesce(public.login_confirmed_email('aaaaaaaa-0000-0000-0000-0000000000ff'), 'null')$q$,
  'fn.one@example.test,null,null');
DELETE FROM auth.users WHERE id IN ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002');

SELECT t.eq('privileges: new tables are not granted to anon by default',
  $q$CREATE TABLE public.zz_future (id int); SELECT has_table_privilege('anon', 'public.zz_future', 'SELECT')::text$q$,
  'false');
DROP TABLE public.zz_future;

SELECT t.eq('privileges: new functions are not executable by anon or authenticated',
  $q$CREATE FUNCTION public.zz_future_fn() RETURNS int LANGUAGE sql AS 'SELECT 1';
     SELECT (has_function_privilege('anon', 'public.zz_future_fn()', 'EXECUTE') OR has_function_privilege('authenticated', 'public.zz_future_fn()', 'EXECUTE'))::text$q$,
  'false');
DROP FUNCTION public.zz_future_fn();

-- Layer 1 on its own: even if a grant sneaks back in, RLS with no policy returns nothing.
GRANT SELECT ON public.kunde TO authenticated;
BEGIN;
SET LOCAL ROLE authenticated;
SELECT count(*) AS n FROM public.kunde \gset
COMMIT;
REVOKE SELECT ON public.kunde FROM authenticated;
SELECT t.eq('rls alone: authenticated with a SELECT grant still sees 0 kunde rows', format('SELECT %L', :'n'), '0');

-- The service role bypasses RLS by design. This documents why its key must never leave the server.
BEGIN;
SET LOCAL ROLE service_role;
SELECT count(*) AS n FROM public.kunde \gset
COMMIT;
SELECT t.eq('service_role bypasses RLS (server only)', format('SELECT (%L::int > 0)::text', :'n'), 'true');
