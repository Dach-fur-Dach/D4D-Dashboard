-- Indexes added from the query review (docs/DATABASE.md Section 9): they exist, and each can serve its route's ORDER BY
-- without a sort step. Sorts are disabled for the plan check because the fixtures are too small for the planner to prefer an index.

CREATE FUNCTION t.sortless_plan(query text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  line text;
  plan text := '';
BEGIN
  PERFORM set_config('enable_sort', 'off', true);
  PERFORM set_config('enable_seqscan', 'off', true);
  FOR line IN EXECUTE 'EXPLAIN (COSTS OFF) ' || query LOOP
    plan := plan || line || E'\n';
  END LOOP;
  RETURN plan;
END $$;

SELECT t.eq('index ' || name || ' has the reviewed definition',
  format('SELECT pg_get_indexdef(%L::regclass)', 'public.' || name),
  definition)
FROM (VALUES
  ('projekt_updated_at_id_idx', 'CREATE INDEX projekt_updated_at_id_idx ON public.projekt USING btree (updated_at, id)'),
  ('wohnung_bezeichnung_idx', 'CREATE INDEX wohnung_bezeichnung_idx ON public.wohnung USING btree (bezeichnung)'),
  ('zaehler_art_created_at_idx', 'CREATE INDEX zaehler_art_created_at_idx ON public.zaehler USING btree (art, created_at)'),
  ('stromvertrag_startdatum_idx', 'CREATE INDEX stromvertrag_startdatum_idx ON public.stromvertrag USING btree (startdatum)')
) AS reviewed(name, definition);

SELECT t.eq(label || ' is served by ' || index_name || ' without a sort',
  format(
    $q$SELECT (position(%L IN t.sortless_plan(%L)) > 0 AND position('Sort' IN t.sortless_plan(%L)) = 0)::text$q$,
    index_name, query, query),
  'true')
FROM (VALUES
  ('admin Projekt keyset page', 'projekt_updated_at_id_idx',
   $q$SELECT id FROM projekt WHERE (updated_at, id) < (now(), gen_random_uuid()) ORDER BY updated_at DESC, id DESC LIMIT 50$q$),
  ('admin Projekt list', 'projekt_updated_at_id_idx', 'SELECT id FROM projekt ORDER BY updated_at DESC'),
  ('overview Wohnungen', 'wohnung_bezeichnung_idx', 'SELECT * FROM wohnung ORDER BY bezeichnung ASC'),
  ('overview Zähler', 'zaehler_art_created_at_idx', 'SELECT * FROM zaehler ORDER BY art ASC, created_at ASC'),
  ('overview Stromverträge', 'stromvertrag_startdatum_idx', 'SELECT * FROM stromvertrag ORDER BY startdatum ASC')
) AS route(label, index_name, query);
