import { randomBytes } from "node:crypto";
import { getTableColumns } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { abrechnung, kunde, wohnung } from "../schema";
import { projekt0004 as projekt, stromvertrag0004 as stromvertrag, zaehler0004 as zaehler } from "./schema-0004";
import type { Drafts } from "./drafts";

/**
 * Renders the prepared data as one SQL script for the Supabase SQL Editor (decided with the human 2026-11-18).
 * Everything runs inside a single DO block: the editor does not keep temp objects between statements, and one
 * statement is atomic however the editor sends it. Supabase generates every id with gen_random_uuid(); the sheet ids
 * only live in a temp table that maps them to the new ids. The script refuses to run twice or on an outdated schema.
 */

const ROWS_PER_INSERT = 200;

function literal(v: unknown): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error(`cannot write ${v} to SQL`);
    return String(v);
  }
  // E'' with escaped backslashes is read the same whether standard_conforming_strings is on or off.
  if (typeof v === "string") return `E'${v.replace(/\\/g, "\\\\").replace(/'/g, "''")}'`;
  throw new Error(`cannot write a ${typeof v} to SQL`);
}

const newId = (table: string, ref: string) => `pg_temp.new_id(${literal(table)}, ${literal(ref)})`;
const linkOrNull = (table: string, ref: string | null) => (ref ? newId(table, ref) : "NULL");

interface SqlRow {
  ref: string;
  /** Foreign keys as SQL expressions, keyed by the Drizzle property name. */
  links: Record<string, string>;
  values: object;
}

function insertStatements(table: PgTable, tableName: string, rows: SqlRow[]): string[] {
  if (rows.length === 0) return [];
  const columns = getTableColumns(table);
  const keys = [...Object.keys(rows[0].links), ...Object.keys(rows[0].values)];
  const columnList = ["id", ...keys.map((k) => columns[k].name)].join(", ");
  const statements: string[] = [];
  for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) {
    const tuples = rows.slice(i, i + ROWS_PER_INSERT).map((r) => {
      const values = r.values as Record<string, unknown>;
      const cells = keys.map((k) => (k in r.links ? r.links[k] : literal(values[k])));
      return `  (${[newId(tableName, r.ref), ...cells].join(", ")})`;
    });
    statements.push(`INSERT INTO public.${tableName} (${columnList}) VALUES\n${tuples.join(",\n")};`);
  }
  return statements;
}

function idMapRows(data: Drafts): string {
  const entries = [
    ...data.kunden.map((d) => ["kunde", d.ref]),
    ...data.projekte.map((d) => ["projekt", d.ref]),
    ...data.wohnungen.map((d) => ["wohnung", d.ref]),
    ...data.zaehler.map((d) => ["zaehler", d.ref]),
    ...data.stromvertraege.map((d) => ["stromvertrag", d.ref]),
    ...data.abrechnungen.map((d) => ["abrechnung", d.ref]),
  ];
  return entries.map(([t, r]) => `  (${literal(t)}, ${literal(r)})`).join(",\n");
}

const DECLARE = `DECLARE
  portal_tables text[] := ARRAY['profile', 'kunde', 'audit_log', 'projekt', 'wohnung', 'zaehler', 'stromvertrag', 'abrechnung'];`;

const PREFLIGHT = `  IF to_regclass('public.kunde') IS NULL THEN
    RAISE EXCEPTION 'Migration 0000_core_schema is not applied. Run apps/api/drizzle/0000_core_schema.sql first.';
  END IF;
  IF to_regprocedure('public.set_updated_at()') IS NULL THEN
    RAISE EXCEPTION 'Migration 0001_hardening is not applied. Run apps/api/drizzle/0001_hardening.sql first.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kunde_rechnungsadresse_valid') THEN
    RAISE EXCEPTION 'Migration 0002_relax_for_import is not applied. Run apps/api/drizzle/0002_relax_for_import.sql first.';
  END IF;
  IF to_regclass('public.belegung') IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 0005 is already applied. This import writes the schema of 0004; run it before 0005, which moves the rows.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = ANY (portal_tables) AND NOT c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'RLS is off on a portal table. Real data is only loaded into the locked-down schema of 0001_hardening.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM unnest(portal_tables) AS t(name), unnest(ARRAY['anon', 'authenticated']) AS r(role)
    WHERE has_table_privilege(r.role, 'public.' || t.name, 'SELECT, INSERT, UPDATE, DELETE')
  ) THEN
    RAISE EXCEPTION 'anon or authenticated can access a portal table. Re-run the privilege revokes of 0001_hardening first.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.kunde) THEN
    RAISE EXCEPTION 'public.kunde is not empty. This import runs once into an empty database and never overwrites data.';
  END IF;`;

const ID_MAP = `CREATE TEMP TABLE import_id (
  tbl text NOT NULL,
  ref text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  PRIMARY KEY (tbl, ref)
);

CREATE FUNCTION pg_temp.new_id(t text, r text) RETURNS uuid LANGUAGE plpgsql AS $fn$
DECLARE result uuid;
BEGIN
  SELECT id INTO result FROM import_id WHERE tbl = t AND ref = r;
  IF result IS NULL THEN RAISE EXCEPTION 'import: no id for % %', t, r; END IF;
  RETURN result;
END
$fn$;`;

const DROP_ID_MAP = `DROP FUNCTION pg_temp.new_id(text, text);
DROP TABLE import_id;`;

const SUMMARY = `SELECT
  (SELECT count(*) FROM public.kunde) AS kunden,
  (SELECT count(*) FROM public.projekt) AS projekte,
  (SELECT count(*) FROM public.wohnung) AS wohnungen,
  (SELECT count(*) FROM public.zaehler) AS zaehler,
  (SELECT count(*) FROM public.stromvertrag) AS stromvertraege,
  (SELECT count(*) FROM public.abrechnung) AS abrechnungen;`;

export function renderImportSql(data: Drafts, generatedAt: Date): string {
  const statements = [
    ...insertStatements(kunde, "kunde", data.kunden.map((d) => ({ ref: d.ref, links: {}, values: d.values }))),
    ...insertStatements(projekt, "projekt", data.projekte.map((d) => ({ ref: d.ref, links: { kundeId: newId("kunde", d.kundeRef) }, values: d.values }))),
    ...insertStatements(wohnung, "wohnung", data.wohnungen.map((d) => ({ ref: d.ref, links: { projektId: newId("projekt", d.projektRef) }, values: d.values }))),
    ...insertStatements(zaehler, "zaehler", data.zaehler.map((d) => ({
      ref: d.ref, links: { projektId: newId("projekt", d.projektRef), wohnungId: linkOrNull("wohnung", d.wohnungRef) }, values: d.values,
    }))),
    ...insertStatements(stromvertrag, "stromvertrag", data.stromvertraege.map((d) => ({ ref: d.ref, links: { wohnungId: newId("wohnung", d.wohnungRef) }, values: d.values }))),
    ...insertStatements(abrechnung, "abrechnung", data.abrechnungen.map((d) => ({ ref: d.ref, links: { stromvertragId: newId("stromvertrag", d.stromvertragRef) }, values: d.values }))),
  ];

  const body = [PREFLIGHT, ID_MAP, `INSERT INTO import_id (tbl, ref) VALUES\n${idMapRows(data)};`, ...statements, DROP_ID_MAP].join("\n\n");
  // A random dollar-quote tag, so no sheet value can close the DO block early.
  const tag = `$import_${randomBytes(8).toString("hex")}$`;
  if (body.includes(tag)) throw new Error("dollar-quote tag collides with the data, run again");

  return [
    `-- D4D Portal: one-time import of the "D4D Portal DB Schema" sheet. Generated ${generatedAt.toISOString()}.`,
    "-- Contains real customer data: never commit, share or paste it anywhere except the Supabase SQL Editor.",
    "-- Run it once in the Supabase SQL Editor. The import is one DO statement: on any error nothing is written.",
    "",
    `DO ${tag}`,
    DECLARE,
    "BEGIN",
    body,
    "END",
    `${tag};`,
    "",
    SUMMARY,
    "",
  ].join("\n");
}
