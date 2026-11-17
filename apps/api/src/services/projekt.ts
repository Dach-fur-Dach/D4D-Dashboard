import { asc, desc, eq, sql } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db } from "../db/client";
import { kunde, projekt, projektIntern, wohnung, zaehler } from "../db/schema";
import { notFound } from "../http/errors";
import { changedFields } from "../validation/fields";
import type { ProjektCreateInput, ProjektInternInput, ProjektUpdateInput } from "../validation/inputs";
import { writeAudit } from "./audit";
import { kontoStatus } from "./kunde";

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

export function listProjekteOfKunde(db: Db, kundeId: string) {
  return db.select(summaryColumns).from(projekt).where(eq(projekt.kundeId, kundeId)).orderBy(asc(projekt.createdAt));
}

export function listAllProjekte(db: Db) {
  return db
    .select({
      ...summaryColumns,
      kundeId: kunde.id,
      kundeName: sql<string>`coalesce(${kunde.firma}, ${kunde.vorname} || ' ' || ${kunde.nachname})`,
      kundeEmail: kunde.email,
      konto: kontoStatus,
    })
    .from(projekt)
    .innerJoin(kunde, eq(kunde.id, projekt.kundeId))
    .orderBy(desc(projekt.updatedAt));
}

/** Only the projekt table: admin-only data lives in projekt_intern and is never joined here. */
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

export function updateProjekt(db: Db, actor: Principal, projektId: string, input: ProjektUpdateInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx.update(projekt).set(input).where(eq(projekt.id, projektId)).returning();
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "projekt", entitaetId: projektId, projektId, aktion: "aendern", changes: changedFields(input) });
    return row;
  });
}

const emptyIntern = { interneNotiz: null, anzahlZaehler: null, jaehrlicheGebuehr: null, einmaligeGebuehr: null, updatedAt: null };

export async function getProjektIntern(db: Db, projektId: string) {
  const [row] = await db.select().from(projektIntern).where(eq(projektIntern.projektId, projektId));
  return row ?? { projektId, ...emptyIntern };
}

export function upsertProjektIntern(db: Db, actor: Principal, projektId: string, input: ProjektInternInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(projektIntern)
      .values({ projektId, ...input })
      .onConflictDoUpdate({ target: projektIntern.projektId, set: input })
      .returning();
    await writeAudit(tx, actor, { entitaet: "projekt_intern", entitaetId: projektId, projektId, aktion: "aendern", changes: changedFields(input) });
    return row;
  });
}
