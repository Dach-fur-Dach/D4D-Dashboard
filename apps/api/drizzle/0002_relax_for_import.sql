ALTER TABLE "kunde" DROP CONSTRAINT "kunde_rechnungsadresse_complete";--> statement-breakpoint
ALTER TABLE "abrechnung" DROP CONSTRAINT "abrechnung_nummer_format";--> statement-breakpoint
ALTER TABLE "projekt" DROP CONSTRAINT "projekt_objektadresse_complete";--> statement-breakpoint
ALTER TABLE "kunde" ALTER COLUMN "vorname" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "kunde" ALTER COLUMN "nachname" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "kunde" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "abrechnung" ALTER COLUMN "verbrauch_gesamt_kwh" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "abrechnung" ALTER COLUMN "pv_anteil_kwh" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "abrechnung" ALTER COLUMN "netzanteil_kwh" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "abrechnung" ALTER COLUMN "autarkie_quote" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "abrechnung" ALTER COLUMN "neuer_abschlag" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "stromvertrag" ALTER COLUMN "vorname" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "stromvertrag" ALTER COLUMN "nachname" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "stromvertrag" ALTER COLUMN "service_modell" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "zaehler" ALTER COLUMN "art" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "projekt" ALTER COLUMN "vertragsstatus" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "projekt" ALTER COLUMN "service_modell" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "projekt" ALTER COLUMN "unterschrift_auftrag" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "kunde" ADD CONSTRAINT "kunde_rechnungsadresse_valid" CHECK ((rechnungs_strasse IS NULL OR btrim(rechnungs_strasse) <> '') AND (rechnungs_hausnummer IS NULL OR btrim(rechnungs_hausnummer) <> '') AND (rechnungs_ort IS NULL OR btrim(rechnungs_ort) <> '') AND (rechnungs_plz IS NULL OR rechnungs_plz ~ '^[0-9]{5}$'));--> statement-breakpoint
ALTER TABLE "abrechnung" ADD CONSTRAINT "abrechnung_nummer_format" CHECK ("abrechnung"."abrechnungsnummer" ~ '^AR-[0-9]{4}-[A-Za-zÄÖÜäöü]{3}-[0-9]{4}-[0-9]{3}$');--> statement-breakpoint
ALTER TABLE "projekt" ADD CONSTRAINT "projekt_objektadresse_valid" CHECK ((objekt_strasse IS NULL OR btrim(objekt_strasse) <> '') AND (objekt_hausnummer IS NULL OR btrim(objekt_hausnummer) <> '') AND (objekt_ort IS NULL OR btrim(objekt_ort) <> '') AND (objekt_plz IS NULL OR objekt_plz ~ '^[0-9]{5}$'));