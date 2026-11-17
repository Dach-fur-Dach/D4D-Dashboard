import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, numeric, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "./auth";
import { addressComplete, createdAt, id, MAX_EUR_PER_KWH, updatedAt } from "./columns";
import { dokumentArt, messstellenbetreiberArt, serviceModell, strompreismodell, vertragsstatus } from "./enums";
import { kunde } from "./kunde";

export const MAX_RESTSTROMTARIF_BYTES = 5 * 1024 * 1024;

/** One Projekt is one building. Everything a kunde may see is here; admin-only data is in projekt_intern. */
export const projekt = pgTable(
  "projekt",
  {
    id: id(),
    kundeId: uuid("kunde_id")
      .notNull()
      .references(() => kunde.id, { onDelete: "restrict" }),
    projektname: text("projektname"),
    objektStrasse: text("objekt_strasse"),
    objektHausnummer: text("objekt_hausnummer"),
    objektPlz: text("objekt_plz"),
    objektOrt: text("objekt_ort"),
    vertragsstatus: vertragsstatus("vertragsstatus").notNull().default("beauftragung"),
    strompreismodell: strompreismodell("strompreismodell"),
    serviceModell: serviceModell("service_modell").notNull().default("standard"),
    grundgebuehrDefault: numeric("grundgebuehr_default", { precision: 8, scale: 2, mode: "number" }),
    pvArbeitspreisDefault: numeric("pv_arbeitspreis_default", { precision: 8, scale: 5, mode: "number" }),
    reststrompreisDefault: numeric("reststrompreis_default", { precision: 8, scale: 5, mode: "number" }),
    abschlagDefault: numeric("abschlag_default", { precision: 8, scale: 2, mode: "number" }),
    oekostrom: boolean("oekostrom"),
    reststromAnbieter: text("reststrom_anbieter"),
    reststromTarif: text("reststrom_tarif"),
    startdatum: date("startdatum"),
    unterschriftAuftrag: boolean("unterschrift_auftrag").notNull().default(false),
    netzbetreiber: text("netzbetreiber"),
    messstellenbetreiber: messstellenbetreiberArt("messstellenbetreiber"),
    gatewayTyp: text("gateway_typ"),
    gatewaySeriennummer: text("gateway_seriennummer"),
    kundeNotiz: text("kunde_notiz"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("projekt_kunde_id_idx").on(t.kundeId),
    unique("projekt_id_kunde_id_key").on(t.id, t.kundeId),
    check("projekt_objektadresse_complete", addressComplete("objekt_strasse", "objekt_hausnummer", "objekt_plz", "objekt_ort")),
    check("projekt_grundgebuehr_nonneg", sql`${t.grundgebuehrDefault} >= 0`),
    check("projekt_abschlag_nonneg", sql`${t.abschlagDefault} >= 0`),
    check(
      "projekt_arbeitspreise_eur_per_kwh",
      sql`${t.pvArbeitspreisDefault} BETWEEN 0 AND ${sql.raw(String(MAX_EUR_PER_KWH))} AND ${t.reststrompreisDefault} BETWEEN 0 AND ${sql.raw(String(MAX_EUR_PER_KWH))}`,
    ),
    check("projekt_kunde_notiz_length", sql`char_length(${t.kundeNotiz}) <= 2000`),
  ],
).enableRLS();

/** Admin-only, one row per Projekt. Kept apart so a kunde query on projekt can never return it, not even with SELECT *. */
export const projektIntern = pgTable(
  "projekt_intern",
  {
    projektId: uuid("projekt_id")
      .primaryKey()
      .references(() => projekt.id, { onDelete: "cascade" }),
    interneNotiz: text("interne_notiz"),
    anzahlZaehler: integer("anzahl_zaehler"),
    jaehrlicheGebuehr: numeric("jaehrliche_gebuehr", { precision: 10, scale: 2, mode: "number" }),
    einmaligeGebuehr: numeric("einmalige_gebuehr", { precision: 10, scale: 2, mode: "number" }),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("projekt_intern_notiz_length", sql`char_length(${t.interneNotiz}) <= 4000`),
    check("projekt_intern_anzahl_zaehler_nonneg", sql`${t.anzahlZaehler} >= 0`),
    check("projekt_intern_gebuehren_nonneg", sql`${t.jaehrlicheGebuehr} >= 0 AND ${t.einmaligeGebuehr} >= 0`),
  ],
).enableRLS();

/** Metadata only. The file itself lives on the API's Docker volume, never in the database. */
export const projektDokument = pgTable(
  "projekt_dokument",
  {
    id: id(),
    projektId: uuid("projekt_id")
      .notNull()
      .references(() => projekt.id, { onDelete: "cascade" }),
    art: dokumentArt("art").notNull(),
    dateiname: text("dateiname").notNull(),
    storagePfad: text("storage_pfad").notNull(),
    groesseBytes: integer("groesse_bytes").notNull(),
    hochgeladenVon: uuid("hochgeladen_von").references(() => authUsers.id, { onDelete: "set null" }),
    hochgeladenAm: timestamp("hochgeladen_am", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("projekt_dokument_projekt_art_key").on(t.projektId, t.art),
    check("projekt_dokument_groesse", sql`${t.groesseBytes} BETWEEN 0 AND ${sql.raw(String(MAX_RESTSTROMTARIF_BYTES))}`),
    check("projekt_dokument_dateiname", sql`btrim(${t.dateiname}) <> '' AND ${t.dateiname} !~ '[/\\\\]'`),
    check("projekt_dokument_pfad_relativ", sql`${t.storagePfad} !~ '(^/|\\.\\.)' AND btrim(${t.storagePfad}) <> ''`),
  ],
).enableRLS();
