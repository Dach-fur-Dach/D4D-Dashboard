import { and, asc, eq, getTableColumns, isNotNull, isNull } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db, DbOrTx } from "../db/client";
import { projekt, stromvertrag, wohnung } from "../db/schema";
import { conflict, notFound } from "../http/errors";
import { changedFields } from "../validation/fields";
import type { StromvertragCreateInput, StromvertragUpdateInput } from "../validation/inputs";
import { writeAudit } from "./audit";

const ANONYMISIERT = "anonymisiert";

const columns = { ...getTableColumns(stromvertrag), wohnungBezeichnung: wohnung.bezeichnung };

export function listStromvertraege(db: Db, projektId: string) {
  return db
    .select(columns)
    .from(stromvertrag)
    .innerJoin(wohnung, eq(wohnung.id, stromvertrag.wohnungId))
    .where(eq(wohnung.projektId, projektId))
    .orderBy(asc(wohnung.bezeichnung), asc(stromvertrag.startdatum));
}

/** Locks the contract row, so two concurrent changes to one contract are applied one after the other. */
async function findInProjekt(tx: DbOrTx, projektId: string, vertragId: string) {
  const [row] = await tx
    .select({ id: stromvertrag.id, enddatum: stromvertrag.enddatum, anonymisiertAt: stromvertrag.anonymisiertAt })
    .from(stromvertrag)
    .innerJoin(wohnung, eq(wohnung.id, stromvertrag.wohnungId))
    .where(and(eq(stromvertrag.id, vertragId), eq(wohnung.projektId, projektId)))
    .for("update", { of: stromvertrag });
  if (!row) throw notFound();
  return row;
}

async function projektDefaults(tx: DbOrTx, projektId: string, wohnungId: string) {
  const [row] = await tx
    .select({
      serviceModell: projekt.serviceModell,
      grundgebuehr: projekt.grundgebuehrDefault,
      pvArbeitspreis: projekt.pvArbeitspreisDefault,
      reststrompreis: projekt.reststrompreisDefault,
      monatlicherAbschlag: projekt.abschlagDefault,
    })
    .from(wohnung)
    .innerJoin(projekt, eq(projekt.id, wohnung.projektId))
    .where(and(eq(wohnung.id, wohnungId), eq(wohnung.projektId, projektId)));
  if (!row) throw notFound();
  return row;
}

export function createStromvertrag(db: Db, actor: Principal, projektId: string, input: StromvertragCreateInput) {
  return db.transaction(async (tx) => {
    const defaults = await projektDefaults(tx, projektId, input.wohnungId);
    const values = { ...defaults, ...stripUndefined(input), wohnungId: input.wohnungId, vorname: input.vorname, nachname: input.nachname };
    const [row] = await tx.insert(stromvertrag).values(values).returning();
    await writeAudit(tx, actor, { entitaet: "stromvertrag", entitaetId: row.id, projektId, aktion: "anlegen", changes: changedFields(input) });
    return row;
  });
}

export function updateStromvertrag(db: Db, actor: Principal, projektId: string, vertragId: string, input: StromvertragUpdateInput) {
  return db.transaction(async (tx) => {
    const current = await findInProjekt(tx, projektId, vertragId);
    if (current.anonymisiertAt) throw conflict("anonymisiert");
    const [row] = await tx.update(stromvertrag).set(input).where(eq(stromvertrag.id, vertragId)).returning();
    await writeAudit(tx, actor, { entitaet: "stromvertrag", entitaetId: vertragId, projektId, aktion: "aendern", changes: changedFields(input) });
    return row;
  });
}

/** Erasure for tenants means anonymising (decided 2026-11-10). Only ended contracts qualify. */
export function anonymiseStromvertrag(db: Db, actor: Principal, projektId: string, vertragId: string) {
  return db.transaction(async (tx) => {
    const current = await findInProjekt(tx, projektId, vertragId);
    if (!current.enddatum) throw conflict("vertrag_laeuft_noch");
    if (current.anonymisiertAt) throw conflict("anonymisiert");
    const [row] = await tx
      .update(stromvertrag)
      .set({ vorname: ANONYMISIERT, nachname: ANONYMISIERT, rechnungsadresse: null, anonymisiertAt: new Date() })
      .where(and(eq(stromvertrag.id, vertragId), isNotNull(stromvertrag.enddatum), isNull(stromvertrag.anonymisiertAt)))
      .returning();
    await writeAudit(tx, actor, {
      entitaet: "stromvertrag",
      entitaetId: vertragId,
      projektId,
      aktion: "aendern",
      changes: ["vorname", "nachname", "rechnungsadresse", "anonymisiertAt"],
    });
    return row;
  });
}

/** Keeps the Projekt default when a field is left out, while an explicit null still clears it. */
function stripUndefined<T extends Record<string, unknown>>(input: T): Partial<T> {
  return Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as Partial<T>;
}
