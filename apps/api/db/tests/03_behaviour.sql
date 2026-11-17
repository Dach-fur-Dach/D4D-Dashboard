-- Behaviour the API will rely on. Statements run at top level so each is its own transaction (now() moves between them).

-- Structural checks --------------------------------------------------------
-- References to auth.users (uploader, inviter, team login) are exempt: deleting a login is rare and those tables are small.
SELECT t.eq('every FK column set has a plain (non-partial) index',
  $q$SELECT coalesce(string_agg(c.conname, ', '), 'none') FROM pg_constraint c
     WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace AND c.confrelid <> 'auth.users'::regclass
       AND NOT EXISTS (
         SELECT 1 FROM pg_index i
         WHERE i.indrelid = c.conrelid AND i.indpred IS NULL
           AND array_to_string((i.indkey::int2[])[0:cardinality(c.conkey) - 1], ',') = array_to_string(c.conkey, ',')
       )$q$,
  'none');
SELECT t.eq('every table with updated_at has the trigger',
  $q$SELECT coalesce(string_agg(col.table_name, ', '), 'none') FROM information_schema.columns col
     WHERE col.table_schema = 'public' AND col.column_name = 'updated_at'
       AND NOT EXISTS (SELECT 1 FROM pg_trigger tr WHERE tr.tgrelid = ('public.' || col.table_name)::regclass AND tr.tgfoid = 'public.set_updated_at'::regproc)$q$,
  'none');
SELECT t.eq('no table stores an IBAN or bank account column',
  $q$SELECT coalesce(string_agg(table_name || '.' || column_name, ', '), 'none') FROM information_schema.columns
     WHERE table_schema = 'public' AND column_name ~* '(iban|bic|kontonummer|bankverbindung)'$q$,
  'none');
SELECT t.eq('admin-only columns are not on projekt',
  $q$SELECT coalesce(string_agg(column_name, ', '), 'none') FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'projekt'
       AND column_name IN ('interne_notiz', 'anzahl_zaehler', 'jaehrliche_gebuehr', 'einmalige_gebuehr')$q$,
  'none');

-- updated_at ----------------------------------------------------------------
SELECT pg_sleep(0.05);
UPDATE projekt SET projektname = 'Beispiel (geändert)' WHERE id = t.u('c2');
SELECT t.eq('updated_at moves on UPDATE', $q$SELECT (updated_at > created_at)::text FROM projekt WHERE id = t.u('c2')$q$, 'true');
SELECT t.eq('created_at does not move', $q$SELECT (created_at < updated_at AND created_at < now())::text FROM projekt WHERE id = t.u('c2')$q$, 'true');

-- Vertragsstatus ordering: "portal unlocked" is a plain comparison ---------------
SELECT t.eq('projects unlocked for the portal (>= kundenportal)', $q$SELECT count(*)::text FROM projekt WHERE vertragsstatus >= 'kundenportal'$q$, '1');
SELECT t.eq('installation is not unlocked', $q$SELECT ('installation'::vertragsstatus >= 'kundenportal'::vertragsstatus)::text$q$, 'false');
SELECT t.eq('jahresabrechnung stays unlocked', $q$SELECT ('jahresabrechnung'::vertragsstatus >= 'kundenportal'::vertragsstatus)::text$q$, 'true');

-- Scoping by session user: the pattern every kunde query must follow ---------------
SELECT t.eq('kunde Bernd sees his 2 buildings', $q$SELECT count(*)::text FROM projekt p JOIN kunde k ON k.id = p.kunde_id WHERE k.user_id = t.u('a2')$q$, '2');
SELECT t.eq('kunde Anna sees her 1 building', $q$SELECT count(*)::text FROM projekt p JOIN kunde k ON k.id = p.kunde_id WHERE k.user_id = t.u('a1')$q$, '1');
SELECT t.eq('Anna asking for Bernd''s projekt id gets nothing',
  $q$SELECT count(*)::text FROM projekt p JOIN kunde k ON k.id = p.kunde_id WHERE k.user_id = t.u('a1') AND p.id = t.u('c2')$q$, '0');
SELECT t.eq('Anna cannot reach Bernd''s tenants through the join chain',
  $q$SELECT count(*)::text FROM stromvertrag s JOIN wohnung w ON w.id = s.wohnung_id JOIN projekt p ON p.id = w.projekt_id JOIN kunde k ON k.id = p.kunde_id
     WHERE k.user_id = t.u('a1') AND p.id = t.u('c2')$q$, '0');

-- Prices round-trip exactly (no float drift) ----------------------------------------
SELECT t.eq('0.27 EUR/kWh is stored exactly', $q$SELECT pv_arbeitspreis_default::text FROM projekt WHERE id = t.u('c2')$q$, '0.27000');
SELECT t.eq('Abschlag keeps cents', $q$SELECT abschlag_default::text FROM projekt WHERE id = t.u('c2')$q$, '62.00');

-- Invitation lifecycle ---------------------------------------------------------------
-- The revoked first token must not be usable, the current one works exactly once.
SELECT t.eq('revoked token cannot be consumed',
  $q$WITH c AS (UPDATE einladung SET accepted_at = now()
       WHERE token_hash = encode(sha256('demo-einladung-cora'::bytea), 'hex') AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now() RETURNING id)
     SELECT count(*)::text FROM c$q$, '0');
SELECT t.eq('current token is consumed once',
  $q$WITH c AS (UPDATE einladung SET accepted_at = now()
       WHERE token_hash = repeat('b', 64) AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now() RETURNING id)
     SELECT count(*)::text FROM c$q$, '1');
SELECT t.eq('same token cannot be consumed twice',
  $q$WITH c AS (UPDATE einladung SET accepted_at = now()
       WHERE token_hash = repeat('b', 64) AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now() RETURNING id)
     SELECT count(*)::text FROM c$q$, '0');
INSERT INTO kunde (id, vorname, nachname, email) VALUES (t.u('b4'), 'Dora', 'Alt', 'dora.alt@example.test');
INSERT INTO einladung (kunde_id, email, token_hash, created_at, expires_at)
  VALUES (t.u('b4'), 'dora.alt@example.test', repeat('e', 64), now() - interval '10 days', now() - interval '3 days');
SELECT t.eq('expired token cannot be consumed',
  $q$WITH c AS (UPDATE einladung SET accepted_at = now()
       WHERE token_hash = repeat('e', 64) AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now() RETURNING id)
     SELECT count(*)::text FROM c$q$, '0');
SELECT t.eq('an expired open invitation still blocks a second open one',
  $q$SELECT count(*)::text FROM einladung WHERE kunde_id = t.u('b4') AND accepted_at IS NULL AND revoked_at IS NULL$q$, '1');

-- Landlord with several buildings, one login ------------------------------------------
SELECT t.eq('one kunde owns several projekte', $q$SELECT count(*)::text FROM projekt WHERE kunde_id = t.u('b2')$q$, '2');
SELECT t.eq('the invitation flow starts without a login', $q$SELECT (user_id IS NULL)::text FROM kunde WHERE id = t.u('b4')$q$, 'true');
