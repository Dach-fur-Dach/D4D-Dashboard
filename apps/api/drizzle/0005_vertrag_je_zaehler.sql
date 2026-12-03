-- Hand-checked: contracts per Zähler, Belegung history, standard conditions without Abschlag, onboarding step 4.
-- Approved by P1a6 on 2026-12-03 (docs/DECISIONS.md). Real data exists, so every existing row is moved, none is dropped:
--   * every stromvertrag (one per tenant and Wohnung) gets the Wohnung's Zähler and a belegung with its tenant and dates;
--   * a Wohnung with contracts but no meter gets an Unterzähler named like the Wohnung, so no contract is left behind;
--   * projekt.abschlag_default is copied into open contracts without an Abschlag before the column goes.
-- The DDL matches meta/0005_snapshot.json; the data steps and the overlap and privilege rules are hand-written.

-- 1. Enums. The new audit value is not used inside this migration, so ADD VALUE is safe in its transaction.
ALTER TYPE "public"."audit_entitaet" ADD VALUE 'belegung';--> statement-breakpoint
CREATE TYPE "public"."installation_status" AS ENUM('hardware_verschickt', 'installation_vor_ort', 'pruefung', 'abgeschlossen');--> statement-breakpoint
CREATE TYPE "public"."stromvertrag_status" AS ENUM('nicht_erstellt', 'wartet_auf_unterschrift', 'unterschrieben');--> statement-breakpoint

-- 2. projekt: PV share for the Abschlag formula and the installation step.
ALTER TABLE "projekt" ADD COLUMN "pv_anteil_prognose" numeric(4, 3);--> statement-breakpoint
ALTER TABLE "projekt" ADD COLUMN "installation_termin" date;--> statement-breakpoint
ALTER TABLE "projekt" ADD COLUMN "installation_todos" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "projekt" ADD COLUMN "installation_gemeldet_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projekt" ADD COLUMN "installation_status" "installation_status";--> statement-breakpoint
ALTER TABLE "projekt" ADD CONSTRAINT "projekt_pv_anteil_prognose_range" CHECK ("projekt"."pv_anteil_prognose" BETWEEN 0 AND 1);--> statement-breakpoint

-- 3. zaehler: label and Mieterstrom flag. The label is filled in step 6 before it becomes NOT NULL.
ALTER TABLE "zaehler" ADD COLUMN "bezeichnung" text;--> statement-breakpoint
ALTER TABLE "zaehler" ADD COLUMN "mieterstrom" boolean DEFAULT true NOT NULL;--> statement-breakpoint

-- 4. belegung: the tenant history of a Zähler.
CREATE TABLE "belegung" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"zaehler_id" uuid NOT NULL,
	"vorname" text,
	"nachname" text,
	"email" text,
	"rechnungsadresse" text,
	"von" date,
	"bis" date,
	"anonymisiert_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "belegung_id_zaehler_id_key" UNIQUE("id","zaehler_id"),
	CONSTRAINT "belegung_name_not_blank" CHECK (btrim("belegung"."vorname") <> '' AND btrim("belegung"."nachname") <> ''),
	CONSTRAINT "belegung_email_shape" CHECK ("belegung"."email" ~ '^[^@\s]+@[^@\s]+$'),
	CONSTRAINT "belegung_period" CHECK ("belegung"."bis" IS NULL OR ("belegung"."von" IS NOT NULL AND "belegung"."bis" >= "belegung"."von"))
);
--> statement-breakpoint
ALTER TABLE "belegung" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "belegung" ADD CONSTRAINT "belegung_zaehler_id_zaehler_id_fk" FOREIGN KEY ("zaehler_id") REFERENCES "public"."zaehler"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "belegung_zaehler_id_idx" ON "belegung" USING btree ("zaehler_id");--> statement-breakpoint
CREATE UNIQUE INDEX "belegung_one_open_per_zaehler" ON "belegung" USING btree ("zaehler_id") WHERE "belegung"."bis" IS NULL;--> statement-breakpoint

-- 5. stromvertrag: new columns next to the old ones; startdatum and enddatum keep their values under the new names.
ALTER TABLE "stromvertrag" ADD COLUMN "zaehler_id" uuid;--> statement-breakpoint
ALTER TABLE "stromvertrag" ADD COLUMN "belegung_id" uuid;--> statement-breakpoint
ALTER TABLE "stromvertrag" ADD COLUMN "status" "stromvertrag_status" DEFAULT 'nicht_erstellt' NOT NULL;--> statement-breakpoint
ALTER TABLE "stromvertrag" ADD COLUMN "verbrauch_geschaetzt_kwh" integer;--> statement-breakpoint
ALTER TABLE "stromvertrag" ADD COLUMN "abschlag_manuell" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stromvertrag" ADD COLUMN "preise_abweichend" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "stromvertrag" RENAME COLUMN "startdatum" TO "von";--> statement-breakpoint
ALTER TABLE "stromvertrag" RENAME COLUMN "enddatum" TO "bis";--> statement-breakpoint
ALTER INDEX "stromvertrag_startdatum_idx" RENAME TO "stromvertrag_von_idx";--> statement-breakpoint
-- Re-created so its stored text names the new columns; the rule itself is unchanged.
ALTER TABLE "stromvertrag" DROP CONSTRAINT "stromvertrag_period";--> statement-breakpoint
ALTER TABLE "stromvertrag" ADD CONSTRAINT "stromvertrag_period" CHECK ("stromvertrag"."bis" IS NULL OR ("stromvertrag"."von" IS NOT NULL AND "stromvertrag"."bis" >= "stromvertrag"."von"));--> statement-breakpoint

-- 6. Data.
-- 6a. A Wohnung with contracts but no meter gets an Unterzähler. Allowed by every zaehler rule: art unterzaehler with a
--     Wohnung, the Wohnung has no Unterzähler yet, no numbers set.
INSERT INTO "zaehler" ("projekt_id", "wohnung_id", "art", "bezeichnung")
SELECT w."projekt_id", w."id", 'unterzaehler', w."bezeichnung"
FROM "wohnung" w
WHERE EXISTS (SELECT 1 FROM "stromvertrag" s WHERE s."wohnung_id" = w."id")
  AND NOT EXISTS (SELECT 1 FROM "zaehler" z WHERE z."wohnung_id" = w."id");--> statement-breakpoint

-- 6b. Labels: the Wohnung's label for meters in a Wohnung, else the art, else a meter number.
UPDATE "zaehler" z
SET "bezeichnung" = coalesce(
  (SELECT nullif(btrim(w."bezeichnung"), '') FROM "wohnung" w WHERE w."id" = z."wohnung_id"),
  CASE z."art"
    WHEN 'unterzaehler' THEN 'Unterzähler'
    WHEN 'allgemeinstrom' THEN 'Allgemeinstrom'
    WHEN 'waermepumpe' THEN 'Wärmepumpe'
    WHEN 'pv_erzeugung' THEN 'PV-Erzeugung'
    WHEN 'summenzaehler' THEN 'Summenzähler'
  END,
  nullif(btrim(z."zaehlernummer_d4d"), ''),
  nullif(btrim(z."zaehlernummer_alt"), ''),
  'Zähler'
)
WHERE z."bezeichnung" IS NULL;--> statement-breakpoint
-- Wohnung labels may be up to 100 characters already (wohnungInput), so the length rule holds; this only guards imported rows.
UPDATE "zaehler" SET "bezeichnung" = left("bezeichnung", 100) WHERE char_length("bezeichnung") > 100;--> statement-breakpoint

-- 6c. Generation and sum meters are not billed to anyone, so they do not take part in Mieterstrom.
UPDATE "zaehler" SET "mieterstrom" = false WHERE "art" IN ('pv_erzeugung', 'summenzaehler');--> statement-breakpoint

-- 6d. Each contract moves to its Wohnung's meter: the Unterzähler, else (imported meter without art) the oldest one.
--     zaehler_art_matches_wohnung allows only those two kinds on a Wohnung, and 6a gave every such Wohnung a meter.
UPDATE "stromvertrag" s
SET "zaehler_id" = (
  SELECT z."id" FROM "zaehler" z
  WHERE z."wohnung_id" = s."wohnung_id"
  ORDER BY (z."art" = 'unterzaehler') DESC NULLS LAST, z."created_at", z."id"
  LIMIT 1
);--> statement-breakpoint

-- 6e. One belegung per contract with the contract's tenant, dates and anonymisation. Every existing contract is a
--     tenant contract: before this migration a contract always belonged to a tenant in a Wohnung.
UPDATE "stromvertrag" SET "belegung_id" = gen_random_uuid();--> statement-breakpoint
INSERT INTO "belegung" ("id", "zaehler_id", "vorname", "nachname", "rechnungsadresse", "von", "bis", "anonymisiert_at", "created_at", "updated_at")
SELECT s."belegung_id", s."zaehler_id", s."vorname", s."nachname", s."rechnungsadresse", s."von", s."bis", s."anonymisiert_at", s."created_at", s."updated_at"
FROM "stromvertrag" s;--> statement-breakpoint

-- 6f. Existing contracts with a start date count as signed; without one they wait for a signature.
UPDATE "stromvertrag" SET "status" = CASE WHEN "von" IS NOT NULL THEN 'unterschrieben'::"stromvertrag_status" ELSE 'wartet_auf_unterschrift'::"stromvertrag_status" END;--> statement-breakpoint

-- 6h (runs before 6g). Abschläge already on a contract were typed in, not calculated: the formula must not overwrite them.
UPDATE "stromvertrag" SET "abschlag_manuell" = true WHERE "monatlicher_abschlag" IS NOT NULL;--> statement-breakpoint

-- 6g. The project Abschlag moves into the open contracts that have none, then the column goes (step 7).
UPDATE "stromvertrag" s
SET "monatlicher_abschlag" = p."abschlag_default"
FROM "zaehler" z
JOIN "projekt" p ON p."id" = z."projekt_id"
WHERE z."id" = s."zaehler_id"
  AND s."bis" IS NULL
  AND s."monatlicher_abschlag" IS NULL
  AND p."abschlag_default" IS NOT NULL;--> statement-breakpoint

-- 6i. A contract whose own price differs from the project's standard condition keeps it on purpose.
UPDATE "stromvertrag" s
SET "preise_abweichend" = true
FROM "zaehler" z
JOIN "projekt" p ON p."id" = z."projekt_id"
WHERE z."id" = s."zaehler_id"
  AND (
    (s."grundgebuehr" IS NOT NULL AND s."grundgebuehr" IS DISTINCT FROM p."grundgebuehr_default")
    OR (s."pv_arbeitspreis" IS NOT NULL AND s."pv_arbeitspreis" IS DISTINCT FROM p."pv_arbeitspreis_default")
    OR (s."reststrompreis" IS NOT NULL AND s."reststrompreis" IS DISTINCT FROM p."reststrompreis_default")
  );--> statement-breakpoint

-- 7. Lock in the new shape and drop what moved. Every column dropped here was copied above.
ALTER TABLE "zaehler" ALTER COLUMN "bezeichnung" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "zaehler" ADD CONSTRAINT "zaehler_bezeichnung_not_blank" CHECK (btrim("zaehler"."bezeichnung") <> '' AND char_length("zaehler"."bezeichnung") <= 100);--> statement-breakpoint
ALTER TABLE "stromvertrag" ALTER COLUMN "zaehler_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "stromvertrag" ADD CONSTRAINT "stromvertrag_zaehler_id_zaehler_id_fk" FOREIGN KEY ("zaehler_id") REFERENCES "public"."zaehler"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stromvertrag" ADD CONSTRAINT "stromvertrag_belegung_same_zaehler_fk" FOREIGN KEY ("belegung_id","zaehler_id") REFERENCES "public"."belegung"("id","zaehler_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stromvertrag" ADD CONSTRAINT "stromvertrag_verbrauch_nonneg" CHECK ("stromvertrag"."verbrauch_geschaetzt_kwh" >= 0);--> statement-breakpoint
CREATE INDEX "stromvertrag_zaehler_id_idx" ON "stromvertrag" USING btree ("zaehler_id");--> statement-breakpoint
CREATE INDEX "stromvertrag_belegung_zaehler_idx" ON "stromvertrag" USING btree ("belegung_id","zaehler_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stromvertrag_one_open_per_zaehler" ON "stromvertrag" USING btree ("zaehler_id") WHERE "stromvertrag"."bis" IS NULL;--> statement-breakpoint
ALTER TABLE "stromvertrag" DROP CONSTRAINT "stromvertrag_no_overlap";--> statement-breakpoint
ALTER TABLE "stromvertrag" DROP CONSTRAINT "stromvertrag_name_not_blank";--> statement-breakpoint
ALTER TABLE "stromvertrag" DROP CONSTRAINT "stromvertrag_wohnung_id_wohnung_id_fk";--> statement-breakpoint
DROP INDEX "stromvertrag_one_open_per_wohnung";--> statement-breakpoint
DROP INDEX "stromvertrag_wohnung_id_idx";--> statement-breakpoint
ALTER TABLE "stromvertrag" DROP COLUMN "wohnung_id";--> statement-breakpoint
ALTER TABLE "stromvertrag" DROP COLUMN "vorname";--> statement-breakpoint
ALTER TABLE "stromvertrag" DROP COLUMN "nachname";--> statement-breakpoint
ALTER TABLE "stromvertrag" DROP COLUMN "rechnungsadresse";--> statement-breakpoint
ALTER TABLE "stromvertrag" DROP COLUMN "anonymisiert_at";--> statement-breakpoint
ALTER TABLE "projekt" DROP CONSTRAINT "projekt_abschlag_nonneg";--> statement-breakpoint
ALTER TABLE "projekt" DROP COLUMN "abschlag_default";--> statement-breakpoint

-- 8. Hardening for the new rows, as in 0001.
CREATE TRIGGER belegung_set_updated_at BEFORE UPDATE ON public.belegung FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
-- No two dated rows of one Zähler overlap. Rows without a start date are unfinished data, held only to the one-open index.
ALTER TABLE public.belegung ADD CONSTRAINT belegung_no_overlap
  EXCLUDE USING gist (zaehler_id extensions.gist_uuid_ops WITH =, daterange(von, bis, '[]') WITH &&)
  WHERE (von IS NOT NULL);--> statement-breakpoint
ALTER TABLE public.stromvertrag ADD CONSTRAINT stromvertrag_no_overlap
  EXCLUDE USING gist (zaehler_id extensions.gist_uuid_ops WITH =, daterange(von, bis, '[]') WITH &&)
  WHERE (von IS NOT NULL);--> statement-breakpoint
-- The default privileges of 0001 already cover tables created later by the same role; revoked again explicitly in case
-- this migration runs as another role. IF EXISTS keeps it usable on plain Postgres.
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.belegung FROM %I', api_role);
    END IF;
  END LOOP;
END
$$;
