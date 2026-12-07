import { and, asc, desc, eq, getTableColumns, isNull, or } from "drizzle-orm";
import type { Role } from "@d4d/shared";
import type { Db } from "../db/client";
import { abrechnung, abrechnungslauf, belegung, stromvertrag, wohnung, zaehler } from "../db/schema";

/** The invoice fields a landlord reads. The billing run's inputs and cost lines stay with D4D. */
const kundeSpalten = {
  id: abrechnung.id,
  stromvertragId: abrechnung.stromvertragId,
  abrechnungsnummer: abrechnung.abrechnungsnummer,
  zeitraumVon: abrechnung.zeitraumVon,
  zeitraumBis: abrechnung.zeitraumBis,
  anfangszaehlerstand: abrechnung.anfangszaehlerstand,
  endzaehlerstand: abrechnung.endzaehlerstand,
  verbrauchGesamtKwh: abrechnung.verbrauchGesamtKwh,
  verbrauchHochgerechnetKwh: abrechnung.verbrauchHochgerechnetKwh,
  pvAnteilKwh: abrechnung.pvAnteilKwh,
  netzanteilKwh: abrechnung.netzanteilKwh,
  autarkieQuote: abrechnung.autarkieQuote,
  gutschriftNachzahlung: abrechnung.gutschriftNachzahlung,
  neuerAbschlag: abrechnung.neuerAbschlag,
  createdAt: abrechnung.createdAt,
};

/**
 * One billing per contract, so per Zähler; the tenant is null for a contract with the owner, the Wohnung null for a
 * building meter. A landlord sees imported invoices and those of a sent billing run, and only the newest number of a
 * corrected one; admins see every row with all columns.
 */
export async function listAbrechnungen(db: Db, projektId: string, role: Role) {
  const admin = role === "admin";
  const rows = await db
    .select({
      ...(admin ? getTableColumns(abrechnung) : kundeSpalten),
      abrechnungslaufId: abrechnung.abrechnungslaufId,
      zaehlerId: zaehler.id,
      zaehlerBezeichnung: zaehler.bezeichnung,
      wohnungId: wohnung.id,
      wohnungBezeichnung: wohnung.bezeichnung,
      mieterVorname: belegung.vorname,
      mieterNachname: belegung.nachname,
    })
    .from(abrechnung)
    .innerJoin(stromvertrag, eq(stromvertrag.id, abrechnung.stromvertragId))
    .innerJoin(zaehler, eq(zaehler.id, stromvertrag.zaehlerId))
    .leftJoin(wohnung, eq(wohnung.id, zaehler.wohnungId))
    .leftJoin(belegung, eq(belegung.id, stromvertrag.belegungId))
    .leftJoin(abrechnungslauf, eq(abrechnungslauf.id, abrechnung.abrechnungslaufId))
    .where(
      and(eq(zaehler.projektId, projektId), admin ? undefined : or(isNull(abrechnung.abrechnungslaufId), eq(abrechnungslauf.status, "verschickt"))),
    )
    .orderBy(desc(abrechnung.zeitraumBis), asc(zaehler.bezeichnung), desc(abrechnung.abrechnungsnummer));
  if (admin) return rows;
  const gesehen = new Set<string>();
  return rows
    .filter((r) => {
      if (!r.abrechnungslaufId) return true;
      const key = `${r.stromvertragId}|${r.zeitraumVon}`;
      if (gesehen.has(key)) return false;
      gesehen.add(key);
      return true;
    })
    .map(({ abrechnungslaufId: _lauf, ...r }) => r);
}
