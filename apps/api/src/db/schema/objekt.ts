import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, integer, numeric, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, MAX_EUR_PER_KWH, updatedAt } from "./columns";
import { serviceModell, stromvertragStatus, zaehlerArt, zaehlerBauart } from "./enums";
import { projekt } from "./projekt";

/** A residential unit. Stable: tenants come and go on belegung (via the Wohnung's Zähler), the Wohnung stays. */
export const wohnung = pgTable(
  "wohnung",
  {
    id: id(),
    projektId: uuid("projekt_id")
      .notNull()
      .references(() => projekt.id, { onDelete: "cascade" }),
    bezeichnung: text("bezeichnung").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("wohnung_projekt_bezeichnung_key").on(t.projektId, t.bezeichnung),
    unique("wohnung_id_projekt_id_key").on(t.id, t.projektId),
    // The sort keys of the admin overview, which loads whole tables (docs/DATABASE.md Section 9).
    index("wohnung_bezeichnung_idx").on(t.bezeichnung),
    check("wohnung_bezeichnung_not_blank", sql`btrim(${t.bezeichnung}) <> ''`),
  ],
).enableRLS();

/**
 * A meter. An Unterzähler belongs to one Wohnung, every other art belongs to the building only.
 * Numbers are nullable because the landlord fills them in over time. The landlord names each meter ("Whg 1",
 * "Allgemeinstrom", "Wärmepumpe") and ticks whether it takes part in Mieterstrom; art is an internal field D4D sets.
 */
export const zaehler = pgTable(
  "zaehler",
  {
    id: id(),
    projektId: uuid("projekt_id")
      .notNull()
      .references(() => projekt.id, { onDelete: "cascade" }),
    wohnungId: uuid("wohnung_id"),
    bezeichnung: text("bezeichnung").notNull(),
    mieterstrom: boolean("mieterstrom").notNull().default(true),
    // Nullable: imported meters whose kind does not map to an enum value wait here until an admin sets it.
    art: zaehlerArt("art"),
    bauart: zaehlerBauart("bauart"),
    zaehlernummerAlt: text("zaehlernummer_alt"),
    zaehlernummerD4d: text("zaehlernummer_d4d"),
    einbaudatum: date("einbaudatum"),
    lageZaehlerschrank: text("lage_zaehlerschrank"),
    melo: text("melo"),
    malo: text("malo"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Composite key: the Wohnung must be in the same Projekt as the meter. NO ACTION so a Projekt delete can cascade to both.
    foreignKey({ columns: [t.wohnungId, t.projektId], foreignColumns: [wohnung.id, wohnung.projektId], name: "zaehler_wohnung_same_projekt_fk" }),
    index("zaehler_projekt_id_idx").on(t.projektId),
    index("zaehler_wohnung_projekt_idx").on(t.wohnungId, t.projektId),
    index("zaehler_art_created_at_idx").on(t.art, t.createdAt),
    unique("zaehler_d4d_nummer_key").on(t.zaehlernummerD4d),
    unique("zaehler_projekt_alt_nummer_key").on(t.projektId, t.zaehlernummerAlt),
    unique("zaehler_melo_key").on(t.melo),
    uniqueIndex("zaehler_one_unterzaehler_per_wohnung").on(t.wohnungId).where(sql`${t.art} = 'unterzaehler'`),
    check("zaehler_bezeichnung_not_blank", sql`btrim(${t.bezeichnung}) <> '' AND char_length(${t.bezeichnung}) <= 100`),
    check("zaehler_art_matches_wohnung", sql`(${t.art} = 'unterzaehler') = (${t.wohnungId} IS NOT NULL)`),
    check("zaehler_melo_format", sql`${t.melo} ~ '^[A-Z]{2}[A-Z0-9]{31}$'`),
    check("zaehler_malo_format", sql`${t.malo} ~ '^[0-9]{11}$'`),
    check(
      "zaehler_nummern_not_blank",
      sql`btrim(${t.zaehlernummerAlt}) <> '' AND btrim(${t.zaehlernummerD4d}) <> ''`,
    ),
  ],
).enableRLS();

/**
 * Who lives behind a Zähler and when (tenant history). A meter without a tenant (Allgemeinstrom, Wärmepumpe) has no Belegung.
 * A tenant change ends the open row (bis) and starts a new one; rows are never deleted, erasure means anonymising.
 * The overlap rule (no two dated rows of one Zähler overlap) is in migration 0005.
 */
export const belegung = pgTable(
  "belegung",
  {
    id: id(),
    zaehlerId: uuid("zaehler_id")
      .notNull()
      .references(() => zaehler.id, { onDelete: "restrict" }),
    // Names may be missing on rows moved from imported contracts (decided 2026-11-18); a set name must not be blank.
    vorname: text("vorname"),
    nachname: text("nachname"),
    email: text("email"),
    rechnungsadresse: text("rechnungsadresse"),
    von: date("von"),
    bis: date("bis"),
    anonymisiertAt: timestamp("anonymisiert_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("belegung_zaehler_id_idx").on(t.zaehlerId),
    // Target of the composite key on stromvertrag: a contract's Belegung must sit on the contract's own Zähler.
    unique("belegung_id_zaehler_id_key").on(t.id, t.zaehlerId),
    uniqueIndex("belegung_one_open_per_zaehler").on(t.zaehlerId).where(sql`${t.bis} IS NULL`),
    check("belegung_name_not_blank", sql`btrim(${t.vorname}) <> '' AND btrim(${t.nachname}) <> ''`),
    check("belegung_email_shape", sql`${t.email} ~ '^[^@\\s]+@[^@\\s]+$'`),
    check("belegung_period", sql`${t.bis} IS NULL OR (${t.von} IS NOT NULL AND ${t.bis} >= ${t.von})`),
  ],
).enableRLS();

/**
 * The electricity contract of one Zähler. The counterparty is the Belegung's tenant, or the owner (Vermieter) when
 * belegungId is null (Allgemeinstrom, Wärmepumpe). Prices are copies of the Projekt's standard conditions made when the
 * contract is created, never references (decided 2026-12-03). The Abschlag lives here only.
 * One open contract per Zähler is enforced here, the overlap rule for dated contracts in migration 0005.
 */
export const stromvertrag = pgTable(
  "stromvertrag",
  {
    id: id(),
    zaehlerId: uuid("zaehler_id")
      .notNull()
      .references(() => zaehler.id, { onDelete: "restrict" }),
    belegungId: uuid("belegung_id"),
    status: stromvertragStatus("status").notNull().default("nicht_erstellt"),
    serviceModell: serviceModell("service_modell").default("standard"),
    von: date("von"),
    bis: date("bis"),
    grundgebuehr: numeric("grundgebuehr", { precision: 8, scale: 2, mode: "number" }),
    pvArbeitspreis: numeric("pv_arbeitspreis", { precision: 8, scale: 5, mode: "number" }),
    reststrompreis: numeric("reststrompreis", { precision: 8, scale: 5, mode: "number" }),
    verbrauchGeschaetztKwh: integer("verbrauch_geschaetzt_kwh"),
    monatlicherAbschlag: numeric("monatlicher_abschlag", { precision: 8, scale: 2, mode: "number" }),
    // True once someone typed the Abschlag instead of taking the calculated proposal.
    abschlagManuell: boolean("abschlag_manuell").notNull().default(false),
    // True when this contract's prices were unlocked and differ from the standard conditions on purpose.
    preiseAbweichend: boolean("preise_abweichend").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // NULL belegung_id (owner contract) skips the key: MATCH SIMPLE.
    foreignKey({
      columns: [t.belegungId, t.zaehlerId],
      foreignColumns: [belegung.id, belegung.zaehlerId],
      name: "stromvertrag_belegung_same_zaehler_fk",
    }),
    index("stromvertrag_zaehler_id_idx").on(t.zaehlerId),
    index("stromvertrag_belegung_zaehler_idx").on(t.belegungId, t.zaehlerId),
    // Sort key of the admin overview (docs/DATABASE.md Section 9).
    index("stromvertrag_von_idx").on(t.von),
    uniqueIndex("stromvertrag_one_open_per_zaehler").on(t.zaehlerId).where(sql`${t.bis} IS NULL`),
    check("stromvertrag_period", sql`${t.bis} IS NULL OR (${t.von} IS NOT NULL AND ${t.bis} >= ${t.von})`),
    check("stromvertrag_grundgebuehr_nonneg", sql`${t.grundgebuehr} >= 0`),
    check("stromvertrag_abschlag_nonneg", sql`${t.monatlicherAbschlag} >= 0`),
    check("stromvertrag_verbrauch_nonneg", sql`${t.verbrauchGeschaetztKwh} >= 0`),
    check(
      "stromvertrag_arbeitspreise_eur_per_kwh",
      sql`${t.pvArbeitspreis} BETWEEN 0 AND ${sql.raw(String(MAX_EUR_PER_KWH))} AND ${t.reststrompreis} BETWEEN 0 AND ${sql.raw(String(MAX_EUR_PER_KWH))}`,
    ),
  ],
).enableRLS();

/**
 * One annual invoice per billing period of one stromvertrag. Stores results only (decided 2026-11-16):
 * line items and a net/gross split are not modelled yet. A correction is a new row with the next sequence number.
 */
export const abrechnung = pgTable(
  "abrechnung",
  {
    id: id(),
    stromvertragId: uuid("stromvertrag_id")
      .notNull()
      .references(() => stromvertrag.id, { onDelete: "restrict" }),
    abrechnungsnummer: text("abrechnungsnummer").notNull().unique(),
    zeitraumVon: date("zeitraum_von").notNull(),
    zeitraumBis: date("zeitraum_bis").notNull(),
    anfangszaehlerstand: numeric("anfangszaehlerstand", { precision: 12, scale: 3, mode: "number" }).notNull(),
    endzaehlerstand: numeric("endzaehlerstand", { precision: 12, scale: 3, mode: "number" }).notNull(),
    // The derived values may be missing in imported invoices; the checks below still hold whenever they are set.
    verbrauchGesamtKwh: numeric("verbrauch_gesamt_kwh", { precision: 12, scale: 3, mode: "number" }),
    verbrauchHochgerechnetKwh: numeric("verbrauch_hochgerechnet_kwh", { precision: 12, scale: 3, mode: "number" }).notNull(),
    pvAnteilKwh: numeric("pv_anteil_kwh", { precision: 12, scale: 3, mode: "number" }),
    netzanteilKwh: numeric("netzanteil_kwh", { precision: 12, scale: 3, mode: "number" }),
    autarkieQuote: numeric("autarkie_quote", { precision: 5, scale: 2, mode: "number" }),
    gutschriftNachzahlung: numeric("gutschrift_nachzahlung", { precision: 10, scale: 2, mode: "number" }).notNull(),
    neuerAbschlag: numeric("neuer_abschlag", { precision: 8, scale: 2, mode: "number" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("abrechnung_stromvertrag_id_idx").on(t.stromvertragId),
    // AR-YYYY-XXX-ZZZZ-NNN: year, first 3 letters of the Projekt (umlauts included), last 4 digits of the meter number, correction sequence.
    check("abrechnung_nummer_format", sql`${t.abrechnungsnummer} ~ '^AR-[0-9]{4}-[A-Za-zÄÖÜäöü]{3}-[0-9]{4}-[0-9]{3}$'`),
    check("abrechnung_zeitraum", sql`${t.zeitraumBis} > ${t.zeitraumVon}`),
    check("abrechnung_zaehlerstaende", sql`${t.anfangszaehlerstand} >= 0 AND ${t.endzaehlerstand} >= ${t.anfangszaehlerstand}`),
    check("abrechnung_verbrauch_gesamt", sql`${t.verbrauchGesamtKwh} = ${t.endzaehlerstand} - ${t.anfangszaehlerstand}`),
    check("abrechnung_anteile", sql`${t.pvAnteilKwh} >= 0 AND ${t.netzanteilKwh} >= 0 AND ${t.pvAnteilKwh} + ${t.netzanteilKwh} = ${t.verbrauchGesamtKwh}`),
    check("abrechnung_hochgerechnet_nonneg", sql`${t.verbrauchHochgerechnetKwh} >= 0`),
    check("abrechnung_autarkie_prozent", sql`${t.autarkieQuote} BETWEEN 0 AND 100`),
    check("abrechnung_neuer_abschlag_nonneg", sql`${t.neuerAbschlag} >= 0`),
  ],
).enableRLS();
