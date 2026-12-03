import { asc, desc, eq, getTableColumns } from "drizzle-orm";
import type { Db } from "../db/client";
import { abrechnung, belegung, stromvertrag, wohnung, zaehler } from "../db/schema";

/**
 * Read-only for now: invoices are produced by the billing run, which comes with the tenant data. One billing per contract,
 * so per Zähler; the tenant is null for a contract with the owner, the Wohnung null for a building meter.
 */
export function listAbrechnungen(db: Db, projektId: string) {
  return db
    .select({
      ...getTableColumns(abrechnung),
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
    .where(eq(zaehler.projektId, projektId))
    .orderBy(desc(abrechnung.zeitraumBis), asc(zaehler.bezeichnung), asc(abrechnung.abrechnungsnummer));
}
