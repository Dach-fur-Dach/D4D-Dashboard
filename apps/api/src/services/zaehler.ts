import { and, asc, eq } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db } from "../db/client";
import { zaehler } from "../db/schema";
import { notFound } from "../http/errors";
import { changedFields } from "../validation/fields";
import type { ZaehlerCreateInput, ZaehlerUpdateInput } from "../validation/inputs";
import { writeAudit } from "./audit";

const inProjekt = (projektId: string, zaehlerId: string) => and(eq(zaehler.id, zaehlerId), eq(zaehler.projektId, projektId));

export function listZaehler(db: Db, projektId: string) {
  return db.select().from(zaehler).where(eq(zaehler.projektId, projektId)).orderBy(asc(zaehler.art), asc(zaehler.createdAt));
}

/** The composite foreign key rejects a wohnungId from another Projekt, so no extra lookup is needed. */
export function createZaehler(db: Db, actor: Principal, projektId: string, input: ZaehlerCreateInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(zaehler).values({ ...input, projektId }).returning();
    await writeAudit(tx, actor, { entitaet: "zaehler", entitaetId: row.id, projektId, aktion: "anlegen", changes: changedFields(input) });
    return row;
  });
}

export function updateZaehler(db: Db, actor: Principal, projektId: string, zaehlerId: string, input: ZaehlerUpdateInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx.update(zaehler).set(input).where(inProjekt(projektId, zaehlerId)).returning();
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "zaehler", entitaetId: zaehlerId, projektId, aktion: "aendern", changes: changedFields(input) });
    return row;
  });
}

export function deleteZaehler(db: Db, actor: Principal, projektId: string, zaehlerId: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx.delete(zaehler).where(inProjekt(projektId, zaehlerId)).returning({ id: zaehler.id });
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "zaehler", entitaetId: zaehlerId, projektId, aktion: "loeschen", changes: [] });
  });
}
