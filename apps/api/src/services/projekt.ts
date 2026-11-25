import { asc, desc, eq, sql } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db } from "../db/client";
import { kunde, projekt, stromvertrag, wohnung, zaehler } from "../db/schema";
import { conflict, notFound } from "../http/errors";
import { changedFields } from "../validation/fields";
import type { ProjektCreateInput, ProjektUpdateInput } from "../validation/inputs";
import type { PageRequest } from "../validation/pagination";
import { writeAudit } from "./audit";
import { kontoStatus } from "./kunde";
import { olderThan, sortKeyOf, toPage } from "./page";

const counts = {
  wohnungCount: sql<number>`(select count(*)::int from ${wohnung} w where w.projekt_id = ${projekt.id})`,
  zaehlerCount: sql<number>`(select count(*)::int from ${zaehler} z where z.projekt_id = ${projekt.id})`,
};

const summaryColumns = {
  id: projekt.id,
  projektname: projekt.projektname,
  objektStrasse: projekt.objektStrasse,
  objektHausnummer: projekt.objektHausnummer,
  objektPlz: projekt.objektPlz,
  objektOrt: projekt.objektOrt,
  vertragsstatus: projekt.vertragsstatus,
  updatedAt: projekt.updatedAt,
  ...counts,
};

/** The landlord next to each Projekt row, for admin lists. The query must join kunde. */
export const kundeSummaryColumns = {
  // concat_ws skips NULL parts; imported Kunden may lack a first or last name.
  kundeName: sql<string | null>`coalesce(${kunde.firma}, nullif(concat_ws(' ', ${kunde.vorname}, ${kunde.nachname}), ''))`,
  kundeEmail: kunde.email,
  konto: kontoStatus,
};

export function listProjekteOfKunde(db: Db, kundeId: string) {
  return db.select(summaryColumns).from(projekt).where(eq(projekt.kundeId, kundeId)).orderBy(asc(projekt.createdAt));
}

const adminSummaryColumns = { ...summaryColumns, kundeId: kunde.id, ...kundeSummaryColumns };

export function listAllProjekte(db: Db) {
  return db
    .select(adminSummaryColumns)
    .from(projekt)
    .innerJoin(kunde, eq(kunde.id, projekt.kundeId))
    .orderBy(desc(projekt.updatedAt), desc(projekt.id));
}

/** Pages by creation, newest first: updated_at would move rows between pages while an admin edits them. */
export async function pageAllProjekte(db: Db, page: PageRequest) {
  const rows = await db
    .select({ ...adminSummaryColumns, sortKey: sortKeyOf(projekt.createdAt) })
    .from(projekt)
    .innerJoin(kunde, eq(kunde.id, projekt.kundeId))
    .where(olderThan(projekt.createdAt, projekt.id, page.cursor))
    .orderBy(desc(projekt.createdAt), desc(projekt.id))
    .limit(page.limit + 1);
  return toPage(rows, page.limit);
}

/** Only the projekt table, no joins. */
export async function getProjekt(db: Db, projektId: string) {
  const [row] = await db.select().from(projekt).where(eq(projekt.id, projektId));
  if (!row) throw notFound();
  return row;
}

export async function createProjekt(db: Db, actor: Principal, kundeId: string, input: ProjektCreateInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(projekt).values({ ...input, kundeId }).returning();
    await writeAudit(tx, actor, { entitaet: "projekt", entitaetId: row.id, projektId: row.id, aktion: "anlegen", changes: changedFields(input) });
    return row;
  });
}

/**
 * Wohnungen and Zähler go with the Projekt (cascade). Stromverträge never do: they are checked here, and the restrict key on
 * stromvertrag.wohnung_id backs that up, so tenant contracts and invoices are never removed by this route.
 */
export function deleteProjekt(db: Db, actor: Principal, projektId: string) {
  return db.transaction(async (tx) => {
    const [vertrag] = await tx
      .select({ id: stromvertrag.id })
      .from(stromvertrag)
      .innerJoin(wohnung, eq(wohnung.id, stromvertrag.wohnungId))
      .where(eq(wohnung.projektId, projektId))
      .limit(1);
    if (vertrag) throw conflict("in_use");
    const [row] = await tx.delete(projekt).where(eq(projekt.id, projektId)).returning({ id: projekt.id });
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "projekt", entitaetId: projektId, projektId, aktion: "loeschen", changes: [] });
  });
}

export function updateProjekt(db: Db, actor: Principal, projektId: string, input: ProjektUpdateInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx.update(projekt).set(input).where(eq(projekt.id, projektId)).returning();
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "projekt", entitaetId: projektId, projektId, aktion: "aendern", changes: changedFields(input) });
    return row;
  });
}
