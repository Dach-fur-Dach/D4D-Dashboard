-- Behaviour the API will rely on. Statements run at top level so each is its own transaction (now() moves between them).

-- Structural checks --------------------------------------------------------
-- References to auth.users are exempt: deleting a login is rare and those tables are small.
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
  $q$SELECT count(*)::text FROM stromvertrag s JOIN zaehler z ON z.id = s.zaehler_id JOIN projekt p ON p.id = z.projekt_id JOIN kunde k ON k.id = p.kunde_id
     WHERE k.user_id = t.u('a1') AND p.id = t.u('c2')$q$, '0');

-- Prices round-trip exactly (no float drift) ----------------------------------------
SELECT t.eq('0.27 EUR/kWh is stored exactly', $q$SELECT pv_arbeitspreis_default::text FROM projekt WHERE id = t.u('c2')$q$, '0.27000');
SELECT t.eq('Abschlag keeps cents', $q$SELECT monatlicher_abschlag::text FROM stromvertrag WHERE id = t.u('e1')$q$, '62.00');
SELECT t.eq('PV-Anteil keeps three decimals', $q$SELECT pv_anteil_prognose::text FROM projekt WHERE id = t.u('c2')$q$, '0.600');

INSERT INTO kunde (id, vorname, nachname, email) VALUES (t.u('b4'), 'Dora', 'Alt', 'dora.alt@example.test');
-- Landlord with several buildings, one login ------------------------------------------
SELECT t.eq('one kunde owns several projekte', $q$SELECT count(*)::text FROM projekt WHERE kunde_id = t.u('b2')$q$, '2');
SELECT t.eq('a kunde can exist before any login', $q$SELECT (user_id IS NULL)::text FROM kunde WHERE id = t.u('b4')$q$, 'true');
