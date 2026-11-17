CREATE TYPE "public"."audit_aktion" AS ENUM('anlegen', 'aendern', 'loeschen');--> statement-breakpoint
CREATE TYPE "public"."audit_entitaet" AS ENUM('kunde', 'projekt', 'projekt_intern', 'wohnung', 'zaehler', 'stromvertrag', 'einladung');--> statement-breakpoint
CREATE TYPE "public"."dokument_art" AS ENUM('reststromtarif');--> statement-breakpoint
CREATE TYPE "public"."messstellenbetreiber_art" AS ENUM('gmsb', 'wmsb');--> statement-breakpoint
CREATE TYPE "public"."service_modell" AS ENUM('standard', 'premium');--> statement-breakpoint
CREATE TYPE "public"."strompreismodell" AS ENUM('mischpreis', 'pv_reststrom', 'ggv');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('kunde', 'admin');--> statement-breakpoint
CREATE TYPE "public"."vertragsstatus" AS ENUM('beauftragung', 'kickoff', 'mieterstromvertraege', 'installation', 'kundenportal', 'jahresabrechnung');--> statement-breakpoint
CREATE TYPE "public"."zaehler_art" AS ENUM('unterzaehler', 'allgemeinstrom', 'waermepumpe', 'pv_erzeugung', 'summenzaehler');--> statement-breakpoint
CREATE TYPE "public"."zaehler_bauart" AS ENUM('ehz', 'drei_punkt');--> statement-breakpoint
CREATE TABLE "kunde" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"vorname" text NOT NULL,
	"nachname" text NOT NULL,
	"firma" text,
	"email" text NOT NULL,
	"telefon" text,
	"rechnungs_strasse" text,
	"rechnungs_hausnummer" text,
	"rechnungs_plz" text,
	"rechnungs_ort" text,
	"umsatzsteuerpflichtig" boolean,
	"ust_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kunde_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "kunde_name_not_blank" CHECK (btrim("kunde"."vorname") <> '' AND btrim("kunde"."nachname") <> ''),
	CONSTRAINT "kunde_email_shape" CHECK ("kunde"."email" ~ '^[^@\s]+@[^@\s]+$'),
	CONSTRAINT "kunde_rechnungsadresse_complete" CHECK ((rechnungs_strasse IS NULL AND rechnungs_hausnummer IS NULL AND rechnungs_plz IS NULL AND rechnungs_ort IS NULL) OR (rechnungs_strasse IS NOT NULL AND rechnungs_hausnummer IS NOT NULL AND rechnungs_ort IS NOT NULL AND coalesce(rechnungs_plz ~ '^[0-9]{5}$', false) AND btrim(rechnungs_strasse) <> '' AND btrim(rechnungs_hausnummer) <> '' AND btrim(rechnungs_ort) <> '')),
	CONSTRAINT "kunde_ust_id_when_pflichtig" CHECK ("kunde"."umsatzsteuerpflichtig" IS NOT TRUE OR coalesce(replace("kunde"."ust_id", ' ', '') ~ '^DE[0-9]{9}$', false))
);
--> statement-breakpoint
ALTER TABLE "kunde" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "profile" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"role" "user_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profile" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "abrechnung" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"stromvertrag_id" uuid NOT NULL,
	"abrechnungsnummer" text NOT NULL,
	"zeitraum_von" date NOT NULL,
	"zeitraum_bis" date NOT NULL,
	"anfangszaehlerstand" numeric(12, 3) NOT NULL,
	"endzaehlerstand" numeric(12, 3) NOT NULL,
	"verbrauch_gesamt_kwh" numeric(12, 3) NOT NULL,
	"verbrauch_hochgerechnet_kwh" numeric(12, 3) NOT NULL,
	"pv_anteil_kwh" numeric(12, 3) NOT NULL,
	"netzanteil_kwh" numeric(12, 3) NOT NULL,
	"autarkie_quote" numeric(5, 2) NOT NULL,
	"gutschrift_nachzahlung" numeric(10, 2) NOT NULL,
	"neuer_abschlag" numeric(8, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "abrechnung_abrechnungsnummer_unique" UNIQUE("abrechnungsnummer"),
	CONSTRAINT "abrechnung_nummer_format" CHECK ("abrechnung"."abrechnungsnummer" ~ '^AR-[0-9]{4}-[A-Za-z]{3}-[0-9]{4}-[0-9]{3}$'),
	CONSTRAINT "abrechnung_zeitraum" CHECK ("abrechnung"."zeitraum_bis" > "abrechnung"."zeitraum_von"),
	CONSTRAINT "abrechnung_zaehlerstaende" CHECK ("abrechnung"."anfangszaehlerstand" >= 0 AND "abrechnung"."endzaehlerstand" >= "abrechnung"."anfangszaehlerstand"),
	CONSTRAINT "abrechnung_verbrauch_gesamt" CHECK ("abrechnung"."verbrauch_gesamt_kwh" = "abrechnung"."endzaehlerstand" - "abrechnung"."anfangszaehlerstand"),
	CONSTRAINT "abrechnung_anteile" CHECK ("abrechnung"."pv_anteil_kwh" >= 0 AND "abrechnung"."netzanteil_kwh" >= 0 AND "abrechnung"."pv_anteil_kwh" + "abrechnung"."netzanteil_kwh" = "abrechnung"."verbrauch_gesamt_kwh"),
	CONSTRAINT "abrechnung_hochgerechnet_nonneg" CHECK ("abrechnung"."verbrauch_hochgerechnet_kwh" >= 0),
	CONSTRAINT "abrechnung_autarkie_prozent" CHECK ("abrechnung"."autarkie_quote" BETWEEN 0 AND 100),
	CONSTRAINT "abrechnung_neuer_abschlag_nonneg" CHECK ("abrechnung"."neuer_abschlag" >= 0)
);
--> statement-breakpoint
ALTER TABLE "abrechnung" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "stromvertrag" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wohnung_id" uuid NOT NULL,
	"vorname" text NOT NULL,
	"nachname" text NOT NULL,
	"rechnungsadresse" text,
	"service_modell" "service_modell" DEFAULT 'standard' NOT NULL,
	"startdatum" date,
	"enddatum" date,
	"grundgebuehr" numeric(8, 2),
	"pv_arbeitspreis" numeric(8, 5),
	"reststrompreis" numeric(8, 5),
	"monatlicher_abschlag" numeric(8, 2),
	"anonymisiert_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stromvertrag_name_not_blank" CHECK (btrim("stromvertrag"."vorname") <> '' AND btrim("stromvertrag"."nachname") <> ''),
	CONSTRAINT "stromvertrag_period" CHECK ("stromvertrag"."enddatum" IS NULL OR ("stromvertrag"."startdatum" IS NOT NULL AND "stromvertrag"."enddatum" >= "stromvertrag"."startdatum")),
	CONSTRAINT "stromvertrag_grundgebuehr_nonneg" CHECK ("stromvertrag"."grundgebuehr" >= 0),
	CONSTRAINT "stromvertrag_abschlag_nonneg" CHECK ("stromvertrag"."monatlicher_abschlag" >= 0),
	CONSTRAINT "stromvertrag_arbeitspreise_eur_per_kwh" CHECK ("stromvertrag"."pv_arbeitspreis" BETWEEN 0 AND 2 AND "stromvertrag"."reststrompreis" BETWEEN 0 AND 2)
);
--> statement-breakpoint
ALTER TABLE "stromvertrag" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "wohnung" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"projekt_id" uuid NOT NULL,
	"bezeichnung" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wohnung_projekt_bezeichnung_key" UNIQUE("projekt_id","bezeichnung"),
	CONSTRAINT "wohnung_id_projekt_id_key" UNIQUE("id","projekt_id"),
	CONSTRAINT "wohnung_bezeichnung_not_blank" CHECK (btrim("wohnung"."bezeichnung") <> '')
);
--> statement-breakpoint
ALTER TABLE "wohnung" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "zaehler" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"projekt_id" uuid NOT NULL,
	"wohnung_id" uuid,
	"art" "zaehler_art" NOT NULL,
	"bauart" "zaehler_bauart",
	"zaehlernummer_alt" text,
	"zaehlernummer_d4d" text,
	"einbaudatum" date,
	"lage_zaehlerschrank" text,
	"melo" text,
	"malo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zaehler_d4d_nummer_key" UNIQUE("zaehlernummer_d4d"),
	CONSTRAINT "zaehler_projekt_alt_nummer_key" UNIQUE("projekt_id","zaehlernummer_alt"),
	CONSTRAINT "zaehler_melo_key" UNIQUE("melo"),
	CONSTRAINT "zaehler_art_matches_wohnung" CHECK (("zaehler"."art" = 'unterzaehler') = ("zaehler"."wohnung_id" IS NOT NULL)),
	CONSTRAINT "zaehler_melo_format" CHECK ("zaehler"."melo" ~ '^[A-Z]{2}[A-Z0-9]{31}$'),
	CONSTRAINT "zaehler_malo_format" CHECK ("zaehler"."malo" ~ '^[0-9]{11}$'),
	CONSTRAINT "zaehler_nummern_not_blank" CHECK (btrim("zaehler"."zaehlernummer_alt") <> '' AND btrim("zaehler"."zaehlernummer_d4d") <> '')
);
--> statement-breakpoint
ALTER TABLE "zaehler" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "projekt" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kunde_id" uuid NOT NULL,
	"projektname" text,
	"objekt_strasse" text,
	"objekt_hausnummer" text,
	"objekt_plz" text,
	"objekt_ort" text,
	"vertragsstatus" "vertragsstatus" DEFAULT 'beauftragung' NOT NULL,
	"strompreismodell" "strompreismodell",
	"service_modell" "service_modell" DEFAULT 'standard' NOT NULL,
	"grundgebuehr_default" numeric(8, 2),
	"pv_arbeitspreis_default" numeric(8, 5),
	"reststrompreis_default" numeric(8, 5),
	"abschlag_default" numeric(8, 2),
	"oekostrom" boolean,
	"reststrom_anbieter" text,
	"reststrom_tarif" text,
	"startdatum" date,
	"unterschrift_auftrag" boolean DEFAULT false NOT NULL,
	"netzbetreiber" text,
	"messstellenbetreiber" "messstellenbetreiber_art",
	"gateway_typ" text,
	"gateway_seriennummer" text,
	"kunde_notiz" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projekt_id_kunde_id_key" UNIQUE("id","kunde_id"),
	CONSTRAINT "projekt_objektadresse_complete" CHECK ((objekt_strasse IS NULL AND objekt_hausnummer IS NULL AND objekt_plz IS NULL AND objekt_ort IS NULL) OR (objekt_strasse IS NOT NULL AND objekt_hausnummer IS NOT NULL AND objekt_ort IS NOT NULL AND coalesce(objekt_plz ~ '^[0-9]{5}$', false) AND btrim(objekt_strasse) <> '' AND btrim(objekt_hausnummer) <> '' AND btrim(objekt_ort) <> '')),
	CONSTRAINT "projekt_grundgebuehr_nonneg" CHECK ("projekt"."grundgebuehr_default" >= 0),
	CONSTRAINT "projekt_abschlag_nonneg" CHECK ("projekt"."abschlag_default" >= 0),
	CONSTRAINT "projekt_arbeitspreise_eur_per_kwh" CHECK ("projekt"."pv_arbeitspreis_default" BETWEEN 0 AND 2 AND "projekt"."reststrompreis_default" BETWEEN 0 AND 2),
	CONSTRAINT "projekt_kunde_notiz_length" CHECK (char_length("projekt"."kunde_notiz") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "projekt" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "projekt_dokument" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"projekt_id" uuid NOT NULL,
	"art" "dokument_art" NOT NULL,
	"dateiname" text NOT NULL,
	"storage_pfad" text NOT NULL,
	"groesse_bytes" integer NOT NULL,
	"hochgeladen_von" uuid,
	"hochgeladen_am" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projekt_dokument_projekt_art_key" UNIQUE("projekt_id","art"),
	CONSTRAINT "projekt_dokument_groesse" CHECK ("projekt_dokument"."groesse_bytes" BETWEEN 0 AND 5242880),
	CONSTRAINT "projekt_dokument_dateiname" CHECK (btrim("projekt_dokument"."dateiname") <> '' AND "projekt_dokument"."dateiname" !~ '[/\\]'),
	CONSTRAINT "projekt_dokument_pfad_relativ" CHECK ("projekt_dokument"."storage_pfad" !~ '(^/|\.\.)' AND btrim("projekt_dokument"."storage_pfad") <> '')
);
--> statement-breakpoint
ALTER TABLE "projekt_dokument" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "projekt_intern" (
	"projekt_id" uuid PRIMARY KEY NOT NULL,
	"interne_notiz" text,
	"anzahl_zaehler" integer,
	"jaehrliche_gebuehr" numeric(10, 2),
	"einmalige_gebuehr" numeric(10, 2),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projekt_intern_notiz_length" CHECK (char_length("projekt_intern"."interne_notiz") <= 4000),
	CONSTRAINT "projekt_intern_anzahl_zaehler_nonneg" CHECK ("projekt_intern"."anzahl_zaehler" >= 0),
	CONSTRAINT "projekt_intern_gebuehren_nonneg" CHECK ("projekt_intern"."jaehrliche_gebuehr" >= 0 AND "projekt_intern"."einmalige_gebuehr" >= 0)
);
--> statement-breakpoint
ALTER TABLE "projekt_intern" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"entitaet" "audit_entitaet" NOT NULL,
	"entitaet_id" uuid NOT NULL,
	"projekt_id" uuid,
	"aktion" "audit_aktion" NOT NULL,
	"actor_user_id" uuid,
	"actor_email" text NOT NULL,
	"actor_role" "user_role" NOT NULL,
	"changes" text[] DEFAULT '{}'::text[] NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "einladung" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kunde_id" uuid NOT NULL,
	"projekt_id" uuid,
	"email" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "einladung_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "einladung_token_hash_sha256" CHECK ("einladung"."token_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "einladung_email_lowercase" CHECK ("einladung"."email" = lower("einladung"."email") AND "einladung"."email" ~ '^[^@\s]+@[^@\s]+$'),
	CONSTRAINT "einladung_expiry_after_creation" CHECK ("einladung"."expires_at" > "einladung"."created_at"),
	CONSTRAINT "einladung_not_accepted_and_revoked" CHECK ("einladung"."accepted_at" IS NULL OR "einladung"."revoked_at" IS NULL)
);
--> statement-breakpoint
ALTER TABLE "einladung" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "kunde" ADD CONSTRAINT "kunde_user_id_profile_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profile"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile" ADD CONSTRAINT "profile_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "abrechnung" ADD CONSTRAINT "abrechnung_stromvertrag_id_stromvertrag_id_fk" FOREIGN KEY ("stromvertrag_id") REFERENCES "public"."stromvertrag"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stromvertrag" ADD CONSTRAINT "stromvertrag_wohnung_id_wohnung_id_fk" FOREIGN KEY ("wohnung_id") REFERENCES "public"."wohnung"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wohnung" ADD CONSTRAINT "wohnung_projekt_id_projekt_id_fk" FOREIGN KEY ("projekt_id") REFERENCES "public"."projekt"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zaehler" ADD CONSTRAINT "zaehler_projekt_id_projekt_id_fk" FOREIGN KEY ("projekt_id") REFERENCES "public"."projekt"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "zaehler" ADD CONSTRAINT "zaehler_wohnung_same_projekt_fk" FOREIGN KEY ("wohnung_id","projekt_id") REFERENCES "public"."wohnung"("id","projekt_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projekt" ADD CONSTRAINT "projekt_kunde_id_kunde_id_fk" FOREIGN KEY ("kunde_id") REFERENCES "public"."kunde"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projekt_dokument" ADD CONSTRAINT "projekt_dokument_projekt_id_projekt_id_fk" FOREIGN KEY ("projekt_id") REFERENCES "public"."projekt"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projekt_dokument" ADD CONSTRAINT "projekt_dokument_hochgeladen_von_users_id_fk" FOREIGN KEY ("hochgeladen_von") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projekt_intern" ADD CONSTRAINT "projekt_intern_projekt_id_projekt_id_fk" FOREIGN KEY ("projekt_id") REFERENCES "public"."projekt"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "einladung" ADD CONSTRAINT "einladung_kunde_id_kunde_id_fk" FOREIGN KEY ("kunde_id") REFERENCES "public"."kunde"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "einladung" ADD CONSTRAINT "einladung_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "einladung" ADD CONSTRAINT "einladung_projekt_same_kunde_fk" FOREIGN KEY ("projekt_id","kunde_id") REFERENCES "public"."projekt"("id","kunde_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "kunde_email_lower_key" ON "kunde" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "abrechnung_stromvertrag_id_idx" ON "abrechnung" USING btree ("stromvertrag_id");--> statement-breakpoint
CREATE INDEX "stromvertrag_wohnung_id_idx" ON "stromvertrag" USING btree ("wohnung_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stromvertrag_one_open_per_wohnung" ON "stromvertrag" USING btree ("wohnung_id") WHERE "stromvertrag"."enddatum" IS NULL;--> statement-breakpoint
CREATE INDEX "zaehler_projekt_id_idx" ON "zaehler" USING btree ("projekt_id");--> statement-breakpoint
CREATE INDEX "zaehler_wohnung_projekt_idx" ON "zaehler" USING btree ("wohnung_id","projekt_id");--> statement-breakpoint
CREATE UNIQUE INDEX "zaehler_one_unterzaehler_per_wohnung" ON "zaehler" USING btree ("wohnung_id") WHERE "zaehler"."art" = 'unterzaehler';--> statement-breakpoint
CREATE INDEX "projekt_kunde_id_idx" ON "projekt" USING btree ("kunde_id");--> statement-breakpoint
CREATE INDEX "audit_log_entitaet_idx" ON "audit_log" USING btree ("entitaet","entitaet_id","at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "audit_log_projekt_idx" ON "audit_log" USING btree ("projekt_id","at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "einladung_kunde_id_idx" ON "einladung" USING btree ("kunde_id");--> statement-breakpoint
CREATE INDEX "einladung_projekt_kunde_idx" ON "einladung" USING btree ("projekt_id","kunde_id");--> statement-breakpoint
CREATE UNIQUE INDEX "einladung_one_open_per_kunde" ON "einladung" USING btree ("kunde_id") WHERE "einladung"."accepted_at" IS NULL AND "einladung"."revoked_at" IS NULL;