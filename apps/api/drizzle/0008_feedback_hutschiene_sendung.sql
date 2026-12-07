ALTER TYPE "public"."zaehler_bauart" ADD VALUE 'hutschiene';--> statement-breakpoint
ALTER TABLE "projekt" ADD COLUMN "installation_sendungsnummer" text;--> statement-breakpoint
ALTER TABLE "projekt" ADD CONSTRAINT "projekt_installation_sendungsnummer_length" CHECK (char_length("projekt"."installation_sendungsnummer") <= 100);