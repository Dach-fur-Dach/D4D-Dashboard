import { sql } from "drizzle-orm";
import { boolean, check, date, index, numeric, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";
import { addressPartsValid, createdAt, id, MAX_EUR_PER_KWH, updatedAt } from "./columns";
import { messstellenbetreiberArt, serviceModell, strompreismodell, vertragsstatus } from "./enums";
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
    grundgebuehrDefault: numeric("grundgebuehr_default", { precision: 8, scale: 2, mode: "number" }),
    pvArbeitspreisDefault: numeric("pv_arbeitspreis_default", { precision: 8, scale: 5, mode: "number" }),
    reststrompreisDefault: numeric("reststrompreis_default", { precision: 8, scale: 5, mode: "number" }),
    abschlagDefault: numeric("abschlag_default", { precision: 8, scale: 2, mode: "number" }),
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
    check("projekt_abschlag_nonneg", sql`${t.abschlagDefault} >= 0`),
    check(
      "projekt_arbeitspreise_eur_per_kwh",
      sql`${t.pvArbeitspreisDefault} BETWEEN 0 AND ${sql.raw(String(MAX_EUR_PER_KWH))} AND ${t.reststrompreisDefault} BETWEEN 0 AND ${sql.raw(String(MAX_EUR_PER_KWH))}`,
    ),
    check("projekt_kunde_notiz_length", sql`char_length(${t.kundeNotiz}) <= 2000`),
  ],
).enableRLS();
