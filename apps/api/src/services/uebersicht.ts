import { asc, desc, eq, getTableColumns } from "drizzle-orm";
import type { Db } from "../db/client";
import { kunde, projekt, stromvertrag, wohnung, zaehler } from "../db/schema";
import { lastChangeOfProjekt } from "./audit";
import { kundeColumns } from "./kunde";
import { kundeSummaryColumns } from "./projekt";

/**
 * Everything the admin overview shows, for all Projekte at once: five queries in one request instead of five requests
 * per Projekt. Admin only, so nothing here is scoped to a Kunde. The rows have the same shape as the per-Projekt routes.
 */
export async function getAdminUebersicht(db: Db) {
  const [projekte, kunden, wohnungen, zaehlerRows, stromvertraege] = await Promise.all([
    db
      .select({ ...getTableColumns(projekt), ...kundeSummaryColumns, zuletztGeaendert: lastChangeOfProjekt })
      .from(projekt)
      .innerJoin(kunde, eq(kunde.id, projekt.kundeId))
      .orderBy(desc(projekt.updatedAt)),
    db.select(kundeColumns).from(kunde),
    db.select().from(wohnung).orderBy(asc(wohnung.bezeichnung)),
    db.select().from(zaehler).orderBy(asc(zaehler.art), asc(zaehler.createdAt)),
    db.select().from(stromvertrag).orderBy(asc(stromvertrag.startdatum)),
  ]);
  return { projekte, kunden, wohnungen, zaehler: zaehlerRows, stromvertraege };
}
