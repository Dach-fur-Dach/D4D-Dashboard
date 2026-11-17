import { and, asc, eq } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db } from "../db/client";
import { wohnung } from "../db/schema";
import { notFound } from "../http/errors";
import type { WohnungInput } from "../validation/inputs";
import { writeAudit } from "./audit";

const inProjekt = (projektId: string, wohnungId: string) => and(eq(wohnung.id, wohnungId), eq(wohnung.projektId, projektId));

export function listWohnungen(db: Db, projektId: string) {
  return db.select().from(wohnung).where(eq(wohnung.projektId, projektId)).orderBy(asc(wohnung.bezeichnung));
}

export function createWohnung(db: Db, actor: Principal, projektId: string, input: WohnungInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(wohnung).values({ ...input, projektId }).returning();
    await writeAudit(tx, actor, { entitaet: "wohnung", entitaetId: row.id, projektId, aktion: "anlegen", changes: ["bezeichnung"] });
    return row;
  });
}

export function updateWohnung(db: Db, actor: Principal, projektId: string, wohnungId: string, input: WohnungInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx.update(wohnung).set(input).where(inProjekt(projektId, wohnungId)).returning();
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "wohnung", entitaetId: wohnungId, projektId, aktion: "aendern", changes: ["bezeichnung"] });
    return row;
  });
}

/** Fails with 409 in_use while a Stromvertrag exists for the Wohnung: tenant history is never deleted. */
export function deleteWohnung(db: Db, actor: Principal, projektId: string, wohnungId: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx.delete(wohnung).where(inProjekt(projektId, wohnungId)).returning({ id: wohnung.id });
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "wohnung", entitaetId: wohnungId, projektId, aktion: "loeschen", changes: [] });
  });
}
