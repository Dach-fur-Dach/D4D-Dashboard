CREATE INDEX "stromvertrag_startdatum_idx" ON "stromvertrag" USING btree ("startdatum");--> statement-breakpoint
CREATE INDEX "wohnung_bezeichnung_idx" ON "wohnung" USING btree ("bezeichnung");--> statement-breakpoint
CREATE INDEX "zaehler_art_created_at_idx" ON "zaehler" USING btree ("art","created_at");--> statement-breakpoint
CREATE INDEX "projekt_updated_at_id_idx" ON "projekt" USING btree ("updated_at","id");