CREATE TYPE "public"."abrechnung_status" AS ENUM('offen', 'in_bearbeitung', 'erstellt', 'verschickt');--> statement-breakpoint
CREATE TYPE "public"."zaehlerstand_quelle" AS ENUM('manuell', 'import');--> statement-breakpoint
ALTER TYPE "public"."audit_entitaet" ADD VALUE 'zaehlerstand';--> statement-breakpoint
ALTER TYPE "public"."audit_entitaet" ADD VALUE 'abrechnung';--> statement-breakpoint
CREATE TABLE "abrechnungslauf" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"projekt_id" uuid NOT NULL,
	"jahr" integer NOT NULL,
	"status" "abrechnung_status" DEFAULT 'offen' NOT NULL,
	"autarkie_prozent" numeric(5, 2),
	"notiz" text DEFAULT '' NOT NULL,
	"todo" text DEFAULT '' NOT NULL,
	"erstellt_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "abrechnungslauf_projekt_jahr_key" UNIQUE("projekt_id","jahr"),
	CONSTRAINT "abrechnungslauf_jahr_range" CHECK ("abrechnungslauf"."jahr" BETWEEN 2000 AND 2100),
	CONSTRAINT "abrechnungslauf_autarkie_prozent" CHECK ("abrechnungslauf"."autarkie_prozent" BETWEEN 0 AND 100),
	CONSTRAINT "abrechnungslauf_texte" CHECK (char_length("abrechnungslauf"."notiz") <= 2000 AND char_length("abrechnungslauf"."todo") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "abrechnungslauf" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "abrechnungslauf_zaehler" (
	"abrechnungslauf_id" uuid NOT NULL,
	"zaehler_id" uuid NOT NULL,
	"autarkie_prozent" numeric(5, 2),
	"abschlaege_anzahl" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "abrechnungslauf_zaehler_pkey" PRIMARY KEY("abrechnungslauf_id","zaehler_id"),
	CONSTRAINT "abrechnungslauf_zaehler_autarkie_prozent" CHECK ("abrechnungslauf_zaehler"."autarkie_prozent" BETWEEN 0 AND 100),
	CONSTRAINT "abrechnungslauf_zaehler_abschlaege" CHECK ("abrechnungslauf_zaehler"."abschlaege_anzahl" BETWEEN 0 AND 12)
);
--> statement-breakpoint
ALTER TABLE "abrechnungslauf_zaehler" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "zaehlerstand" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"zaehler_id" uuid NOT NULL,
	"datum" date NOT NULL,
	"stand" numeric(12, 3) NOT NULL,
	"quelle" "zaehlerstand_quelle" DEFAULT 'manuell' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zaehlerstand_zaehler_datum_key" UNIQUE("zaehler_id","datum"),
	CONSTRAINT "zaehlerstand_stand_nonneg" CHECK ("zaehlerstand"."stand" >= 0)
);
--> statement-breakpoint
ALTER TABLE "zaehlerstand" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "abrechnung" ADD COLUMN "abrechnungslauf_id" uuid;--> statement-breakpoint
ALTER TABLE "abrechnung" ADD COLUMN "monate" numeric(6, 4);--> statement-breakpoint
ALTER TABLE "abrechnung" ADD COLUMN "grundgebuehr" numeric(8, 2);--> statement-breakpoint
ALTER TABLE "abrechnung" ADD COLUMN "pv_arbeitspreis" numeric(8, 5);--> statement-breakpoint
ALTER TABLE "abrechnung" ADD COLUMN "reststrompreis" numeric(8, 5);--> statement-breakpoint
ALTER TABLE "abrechnung" ADD COLUMN "monatlicher_abschlag" numeric(8, 2);--> statement-breakpoint
ALTER TABLE "abrechnung" ADD COLUMN "abschlaege_anzahl" integer;--> statement-breakpoint
ALTER TABLE "abrechnung" ADD COLUMN "kosten_pv" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "abrechnung" ADD COLUMN "kosten_netz" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "abrechnung" ADD COLUMN "kosten_grundgebuehr" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "abrechnung" ADD COLUMN "kosten_gesamt" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "abrechnung" ADD COLUMN "abschlaege_summe" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "abrechnungslauf" ADD CONSTRAINT "abrechnungslauf_projekt_id_projekt_id_fk" FOREIGN KEY ("projekt_id") REFERENCES "public"."projekt"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "abrechnungslauf_zaehler" ADD CONSTRAINT "abrechnungslauf_zaehler_abrechnungslauf_id_abrechnungslauf_id_fk" FOREIGN KEY ("abrechnungslauf_id") REFERENCES "public"."abrechnungslauf"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "abrechnungslauf_zaehler" ADD CONSTRAINT "abrechnungslauf_zaehler_zaehler_id_zaehler_id_fk" FOREIGN KEY ("zaehler_id") REFERENCES "public"."zaehler"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zaehlerstand" ADD CONSTRAINT "zaehlerstand_zaehler_id_zaehler_id_fk" FOREIGN KEY ("zaehler_id") REFERENCES "public"."zaehler"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "abrechnungslauf_jahr_idx" ON "abrechnungslauf" USING btree ("jahr");--> statement-breakpoint
CREATE INDEX "abrechnungslauf_zaehler_zaehler_idx" ON "abrechnungslauf_zaehler" USING btree ("zaehler_id");--> statement-breakpoint
ALTER TABLE "abrechnung" ADD CONSTRAINT "abrechnung_abrechnungslauf_id_abrechnungslauf_id_fk" FOREIGN KEY ("abrechnungslauf_id") REFERENCES "public"."abrechnungslauf"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "abrechnung_abrechnungslauf_id_idx" ON "abrechnung" USING btree ("abrechnungslauf_id");--> statement-breakpoint
ALTER TABLE "abrechnung" ADD CONSTRAINT "abrechnung_betraege_nonneg" CHECK ("abrechnung"."kosten_pv" >= 0 AND "abrechnung"."kosten_netz" >= 0 AND "abrechnung"."kosten_grundgebuehr" >= 0 AND "abrechnung"."kosten_gesamt" >= 0 AND "abrechnung"."abschlaege_summe" >= 0);--> statement-breakpoint
ALTER TABLE "abrechnung" ADD CONSTRAINT "abrechnung_monate" CHECK ("abrechnung"."monate" > 0 AND "abrechnung"."monate" <= 12);--> statement-breakpoint

-- Hardening for the new tables, as in 0001 and 0005.
CREATE TRIGGER zaehlerstand_set_updated_at BEFORE UPDATE ON public.zaehlerstand FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER abrechnungslauf_set_updated_at BEFORE UPDATE ON public.abrechnungslauf FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
CREATE TRIGGER abrechnungslauf_zaehler_set_updated_at BEFORE UPDATE ON public.abrechnungslauf_zaehler FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();--> statement-breakpoint
-- Supabase's Data API roles get nothing; the API role gets the four row privileges, which a table created by the
-- migration owner otherwise lacks (docs/DATABASE.md Section 10). IF EXISTS keeps it usable on plain Postgres.
DO $$
DECLARE
  api_role text;
  tabelle text;
BEGIN
  FOREACH tabelle IN ARRAY ARRAY['zaehlerstand', 'abrechnungslauf', 'abrechnungslauf_zaehler'] LOOP
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', tabelle, api_role);
      END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'd4d_api') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO d4d_api', tabelle);
    ELSE
      RAISE NOTICE 'Role d4d_api does not exist: grant on public.% skipped', tabelle;
    END IF;
  END LOOP;
END
$$;