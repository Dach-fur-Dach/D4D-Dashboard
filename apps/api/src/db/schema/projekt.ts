import { sql } from "drizzle-orm";
import { boolean, check, date, index, numeric, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { addressPartsValid, createdAt, id, MAX_EUR_PER_KWH, updatedAt } from "./columns";
import { installationStatus, messstellenbetreiberArt, serviceModell, strompreismodell, vertragsstatus } from "./enums";
import { kunde } from "./kunde";

/** One Projekt is one building. */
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
    // Nullable so an import can mark these as unknown; the defaults still apply to Projekte created through the API.
    vertragsstatus: vertragsstatus("vertragsstatus").default("beauftragung"),
    strompreismodell: strompreismodell("strompreismodell"),
    serviceModell: serviceModell("service_modell").default("standard"),
    // Standard conditions ("Empfehlung von Dach für Dach"). A new Stromvertrag copies them; it never references them.
    // No Abschlag here: it belongs to each contract (decided 2026-12-03).
    grundgebuehrDefault: numeric("grundgebuehr_default", { precision: 8, scale: 2, mode: "number" }),
    pvArbeitspreisDefault: numeric("pv_arbeitspreis_default", { precision: 8, scale: 5, mode: "number" }),
    reststrompreisDefault: numeric("reststrompreis_default", { precision: 8, scale: 5, mode: "number" }),
    // Share of consumption covered by PV (0 to 1), from the Wirtschaftlichkeitsrechnung. Set by D4D, feeds the Abschlag formula.
    pvAnteilPrognose: numeric("pv_anteil_prognose", { precision: 4, scale: 3, mode: "number" }),
    oekostrom: boolean("oekostrom"),
    reststromAnbieter: text("reststrom_anbieter"),
    reststromTarif: text("reststrom_tarif"),
    startdatum: date("startdatum"),
    unterschriftAuftrag: boolean("unterschrift_auftrag").default(false),
    netzbetreiber: text("netzbetreiber"),
    messstellenbetreiber: messstellenbetreiberArt("messstellenbetreiber"),
    gatewayTyp: text("gateway_typ"),
    gatewaySeriennummer: text("gateway_seriennummer"),
    kundeNotiz: text("kunde_notiz"),
    // Onboarding step 4. Termin, To-Dos and the "D4D benachrichtigen" time come from the landlord, the status from D4D.
    installationTermin: date("installation_termin"),
    installationTodos: text("installation_todos").array().notNull().default(sql`'{}'::text[]`),
    installationGemeldetAt: timestamp("installation_gemeldet_at", { withTimezone: true }),
    installationStatus: installationStatus("installation_status"),
    // Tracking number of the hardware parcel, set by D4D, shown to the landlord next to the Lieferschein.
    installationSendungsnummer: text("installation_sendungsnummer"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("projekt_kunde_id_idx").on(t.kundeId),
    // Admin Projekt list: sort key plus tiebreaker of the keyset pagination (docs/DATABASE.md Section 9). Ascending on purpose:
    // a backward scan gives "updated_at DESC, id DESC" (NULLS FIRST), which drizzle-kit's ".desc()" (NULLS LAST) would not match.
    index("projekt_updated_at_id_idx").on(t.updatedAt, t.id),
    unique("projekt_id_kunde_id_key").on(t.id, t.kundeId),
    check("projekt_objektadresse_valid", addressPartsValid("objekt_strasse", "objekt_hausnummer", "objekt_plz", "objekt_ort")),
    check("projekt_grundgebuehr_nonneg", sql`${t.grundgebuehrDefault} >= 0`),
    check("projekt_pv_anteil_prognose_range", sql`${t.pvAnteilPrognose} BETWEEN 0 AND 1`),
    check(
      "projekt_arbeitspreise_eur_per_kwh",
      sql`${t.pvArbeitspreisDefault} BETWEEN 0 AND ${sql.raw(String(MAX_EUR_PER_KWH))} AND ${t.reststrompreisDefault} BETWEEN 0 AND ${sql.raw(String(MAX_EUR_PER_KWH))}`,
    ),
    check("projekt_kunde_notiz_length", sql`char_length(${t.kundeNotiz}) <= 2000`),
    check("projekt_installation_sendungsnummer_length", sql`char_length(${t.installationSendungsnummer}) <= 100`),
  ],
).enableRLS();
