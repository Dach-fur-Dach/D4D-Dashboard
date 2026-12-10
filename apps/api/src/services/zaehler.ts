import { and, asc, eq } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db, Tx } from "../db/client";
import { wohnung, zaehler } from "../db/schema";
import { forbidden, HttpError, notFound } from "../http/errors";
import { changedFields } from "../validation/fields";
import type { ZaehlerCreateInput, ZaehlerUpdateInput } from "../validation/inputs";
import { writeAudit } from "./audit";

const inProjekt = (projektId: string, zaehlerId: string) => and(eq(zaehler.id, zaehlerId), eq(zaehler.projektId, projektId));

export function listZaehler(db: Db, projektId: string) {
  return db.select().from(zaehler).where(eq(zaehler.projektId, projektId)).orderBy(asc(zaehler.art), asc(zaehler.createdAt));
}

/**
 * The composite foreign key would also reject it, but a foreign Wohnung that already has a meter would hit the unique
 * index first and answer differently than an unknown id. One lookup gives both the same 400.
 */
async function assertWohnungInProjekt(tx: Tx, projektId: string, wohnungId: string | null | undefined) {
  if (!wohnungId) return;
  const [row] = await tx.select({ id: wohnung.id }).from(wohnung).where(and(eq(wohnung.id, wohnungId), eq(wohnung.projektId, projektId)));
  if (!row) throw new HttpError(400, "validation");
}

export function createZaehler(db: Db, actor: Principal, projektId: string, input: ZaehlerCreateInput) {
  return db.transaction(async (tx) => {
    await assertWohnungInProjekt(tx, projektId, input.wohnungId);
    const [row] = await tx.insert(zaehler).values({ ...input, projektId }).returning();
    await writeAudit(tx, actor, { entitaet: "zaehler", entitaetId: row.id, projektId, aktion: "anlegen", changes: changedFields(input) });
    return row;
  });
}

/** Kinds only D4D sets: a landlord may not relabel such a meter as a Wohnung or Allgemeinstrom. */
const NUR_D4D: ReadonlySet<string> = new Set(["pv_erzeugung", "summenzaehler"]);

export function updateZaehler(db: Db, actor: Principal, projektId: string, zaehlerId: string, input: ZaehlerUpdateInput) {
  return db.transaction(async (tx) => {
    if (actor.role === "kunde" && input.art !== undefined) {
      const [current] = await tx.select({ art: zaehler.art }).from(zaehler).where(inProjekt(projektId, zaehlerId)).for("update");
      if (!current) throw notFound();
      if (current.art && NUR_D4D.has(current.art)) throw forbidden();
    }
    await assertWohnungInProjekt(tx, projektId, input.wohnungId);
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
