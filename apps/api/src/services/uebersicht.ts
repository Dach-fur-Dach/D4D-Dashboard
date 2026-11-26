import { asc, desc, eq, getTableColumns } from "drizzle-orm";
import type { Db } from "../db/client";
import { abrechnung, kunde, projekt, stromvertrag, wohnung, zaehler } from "../db/schema";
import { checkEach, toSummary, today } from "./abrechnungsbereitschaft";
import { lastChangeOfProjekt } from "./audit";
import { kundeColumns } from "./kunde";
import { kundeSummaryColumns } from "./projekt";

/**
 * Everything the admin overview shows, for all Projekte at once: six queries in one request instead of five requests
 * per Projekt. Admin only, so nothing here is scoped to a Kunde. The rows have the same shape as the per-Projekt routes,
 * plus the Abrechnungsbereitschaft badge on each Projekt, computed from the same rows.
 */
export async function getAdminUebersicht(db: Db) {
  const [projekte, kunden, wohnungen, zaehlerRows, stromvertraege, abrechnungen] = await Promise.all([
    db
      .select({ ...getTableColumns(projekt), ...kundeSummaryColumns, zuletztGeaendert: lastChangeOfProjekt })
      .from(projekt)
      .innerJoin(kunde, eq(kunde.id, projekt.kundeId))
      .orderBy(desc(projekt.updatedAt)),
    db.select(kundeColumns).from(kunde),
    db.select().from(wohnung).orderBy(asc(wohnung.bezeichnung)),
    db.select().from(zaehler).orderBy(asc(zaehler.art), asc(zaehler.createdAt)),
    db.select().from(stromvertrag).orderBy(asc(stromvertrag.startdatum)),
    db.select({ stromvertragId: abrechnung.stromvertragId, zeitraumVon: abrechnung.zeitraumVon, zeitraumBis: abrechnung.zeitraumBis }).from(abrechnung),
  ]);
  const bereitschaft = checkEach({ projekte, kunden, wohnungen, zaehler: zaehlerRows, vertraege: stromvertraege, abrechnungen }, today());
  return {
    projekte: projekte.flatMap((p) => {
      const result = bereitschaft.get(p.id);
      return result ? [{ ...p, bereitschaft: toSummary(result) }] : [];
    }),
    kunden,
    wohnungen,
    zaehler: zaehlerRows,
    stromvertraege,
  };
}
