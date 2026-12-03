import { boolean, date, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { messstellenbetreiberArt, serviceModell, strompreismodell, vertragsstatus, zaehlerArt, zaehlerBauart } from "../schema";

/**
 * The three tables the sheet import writes whose shape changed in migration 0005, frozen as of migration 0004. The import
 * was written for that schema and runs once into an empty database before 0005, which then moves its rows to the
 * Zähler, Belegung and Stromvertrag model (docs/DECISIONS.md 2026-12-03). Columns only: the constraints live in the
 * migrations. Not part of drizzle.config.ts, so drizzle-kit never sees these definitions.
 */

export const projekt0004 = pgTable("projekt", {
  id: uuid("id").primaryKey(),
  kundeId: uuid("kunde_id").notNull(),
  projektname: text("projektname"),
  objektStrasse: text("objekt_strasse"),
  objektHausnummer: text("objekt_hausnummer"),
  objektPlz: text("objekt_plz"),
  objektOrt: text("objekt_ort"),
  vertragsstatus: vertragsstatus("vertragsstatus"),
  strompreismodell: strompreismodell("strompreismodell"),
  serviceModell: serviceModell("service_modell"),
  grundgebuehrDefault: numeric("grundgebuehr_default", { precision: 8, scale: 2, mode: "number" }),
  pvArbeitspreisDefault: numeric("pv_arbeitspreis_default", { precision: 8, scale: 5, mode: "number" }),
  reststrompreisDefault: numeric("reststrompreis_default", { precision: 8, scale: 5, mode: "number" }),
  abschlagDefault: numeric("abschlag_default", { precision: 8, scale: 2, mode: "number" }),
  oekostrom: boolean("oekostrom"),
  reststromAnbieter: text("reststrom_anbieter"),
  reststromTarif: text("reststrom_tarif"),
  startdatum: date("startdatum"),
  unterschriftAuftrag: boolean("unterschrift_auftrag"),
  netzbetreiber: text("netzbetreiber"),
  messstellenbetreiber: messstellenbetreiberArt("messstellenbetreiber"),
  gatewayTyp: text("gateway_typ"),
  gatewaySeriennummer: text("gateway_seriennummer"),
  kundeNotiz: text("kunde_notiz"),
});

export const zaehler0004 = pgTable("zaehler", {
  id: uuid("id").primaryKey(),
  projektId: uuid("projekt_id").notNull(),
  wohnungId: uuid("wohnung_id"),
  art: zaehlerArt("art"),
  bauart: zaehlerBauart("bauart"),
  zaehlernummerAlt: text("zaehlernummer_alt"),
  zaehlernummerD4d: text("zaehlernummer_d4d"),
  einbaudatum: date("einbaudatum"),
  lageZaehlerschrank: text("lage_zaehlerschrank"),
  melo: text("melo"),
  malo: text("malo"),
});

export const stromvertrag0004 = pgTable("stromvertrag", {
  id: uuid("id").primaryKey(),
  wohnungId: uuid("wohnung_id").notNull(),
  vorname: text("vorname"),
  nachname: text("nachname"),
  rechnungsadresse: text("rechnungsadresse"),
  serviceModell: serviceModell("service_modell"),
  startdatum: date("startdatum"),
  enddatum: date("enddatum"),
  grundgebuehr: numeric("grundgebuehr", { precision: 8, scale: 2, mode: "number" }),
  pvArbeitspreis: numeric("pv_arbeitspreis", { precision: 8, scale: 5, mode: "number" }),
  reststrompreis: numeric("reststrompreis", { precision: 8, scale: 5, mode: "number" }),
  monatlicherAbschlag: numeric("monatlicher_abschlag", { precision: 8, scale: 2, mode: "number" }),
  anonymisiertAt: timestamp("anonymisiert_at", { withTimezone: true }),
});
