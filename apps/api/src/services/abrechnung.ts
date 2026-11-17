import { asc, desc, eq, getTableColumns } from "drizzle-orm";
import type { Db } from "../db/client";
import { abrechnung, stromvertrag, wohnung } from "../db/schema";

/** Read-only for now: invoices are produced by the billing run, which comes with the tenant data. */
export function listAbrechnungen(db: Db, projektId: string) {
  return db
    .select({
      ...getTableColumns(abrechnung),
      wohnungId: wohnung.id,
      wohnungBezeichnung: wohnung.bezeichnung,
      mieterVorname: stromvertrag.vorname,
      mieterNachname: stromvertrag.nachname,
    })
    .from(abrechnung)
    .innerJoin(stromvertrag, eq(stromvertrag.id, abrechnung.stromvertragId))
    .innerJoin(wohnung, eq(wohnung.id, stromvertrag.wohnungId))
    .where(eq(wohnung.projektId, projektId))
    .orderBy(desc(abrechnung.zeitraumBis), asc(wohnung.bezeichnung), asc(abrechnung.abrechnungsnummer));
}
