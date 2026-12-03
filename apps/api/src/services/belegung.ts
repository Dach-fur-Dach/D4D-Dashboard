import { and, asc, eq, getTableColumns, isNull } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db, DbOrTx } from "../db/client";
import { belegung, stromvertrag, zaehler } from "../db/schema";
import { conflict, notFound } from "../http/errors";
import { changedFields } from "../validation/fields";
import type { BelegungCreateInput, BelegungUpdateInput, MieterwechselInput } from "../validation/inputs";
import { writeAudit } from "./audit";
import { endRunningStromvertrag, insertStromvertrag } from "./stromvertrag";

type BelegungRow = typeof belegung.$inferSelect;

/** Every tenancy of the Projekt's Zähler, ended and anonymised ones included: the tenant history. */
export function listBelegungen(db: Db, projektId: string) {
  return db
    .select(getTableColumns(belegung))
    .from(belegung)
    .innerJoin(zaehler, eq(zaehler.id, belegung.zaehlerId))
    .where(eq(zaehler.projektId, projektId))
    .orderBy(asc(zaehler.bezeichnung), asc(belegung.von));
}

/** Locks the Zähler, so a tenant change and a new tenancy on the same meter run one after the other. */
async function lockZaehler(tx: DbOrTx, projektId: string, zaehlerId: string): Promise<void> {
  const [row] = await tx
    .select({ id: zaehler.id })
    .from(zaehler)
    .where(and(eq(zaehler.id, zaehlerId), eq(zaehler.projektId, projektId)))
    .for("update");
  if (!row) throw notFound();
}

async function findInProjekt(tx: DbOrTx, projektId: string, belegungId: string): Promise<BelegungRow> {
  const [row] = await tx
    .select(getTableColumns(belegung))
    .from(belegung)
    .innerJoin(zaehler, eq(zaehler.id, belegung.zaehlerId))
    .where(and(eq(belegung.id, belegungId), eq(zaehler.projektId, projektId)))
    .for("update", { of: belegung });
  if (!row) throw notFound();
  return row;
}

async function insertBelegung(tx: DbOrTx, actor: Principal, projektId: string, zaehlerId: string, input: BelegungCreateInput) {
  const [row] = await tx.insert(belegung).values({ ...input, zaehlerId }).returning();
  await writeAudit(tx, actor, { entitaet: "belegung", entitaetId: row.id, projektId, aktion: "anlegen", changes: changedFields(input) });
  return row;
}

/**
 * A running contract drafted before the tenant was known (no counterparty, status nicht_erstellt) becomes the new
 * tenant's contract. A contract already sent for signature keeps its counterparty.
 */
async function adoptDraftVertrag(tx: DbOrTx, actor: Principal, projektId: string, tenancy: BelegungRow) {
  const [adopted] = await tx
    .update(stromvertrag)
    .set({ belegungId: tenancy.id })
    .where(
      and(
        eq(stromvertrag.zaehlerId, tenancy.zaehlerId),
        isNull(stromvertrag.bis),
        isNull(stromvertrag.belegungId),
        eq(stromvertrag.status, "nicht_erstellt"),
      ),
    )
    .returning({ id: stromvertrag.id });
  if (adopted) await writeAudit(tx, actor, { entitaet: "stromvertrag", entitaetId: adopted.id, projektId, aktion: "aendern", changes: ["belegungId"] });
}

/** First tenant of a Zähler. A second running tenancy is refused (409 conflict): that is a Mieterwechsel. */
export function createBelegung(db: Db, actor: Principal, projektId: string, zaehlerId: string, input: BelegungCreateInput) {
  return db.transaction(async (tx) => {
    await lockZaehler(tx, projektId, zaehlerId);
    const row = await insertBelegung(tx, actor, projektId, zaehlerId, input);
    await adoptDraftVertrag(tx, actor, projektId, row);
    return row;
  });
}

/** Corrects a tenant's data. An anonymised tenancy stays anonymised. */
export function updateBelegung(db: Db, actor: Principal, projektId: string, belegungId: string, input: BelegungUpdateInput) {
  return db.transaction(async (tx) => {
    const current = await findInProjekt(tx, projektId, belegungId);
    if (current.anonymisiertAt) throw conflict("anonymisiert");
    const [row] = await tx.update(belegung).set(input).where(eq(belegung.id, belegungId)).returning();
    await writeAudit(tx, actor, { entitaet: "belegung", entitaetId: belegungId, projektId, aktion: "aendern", changes: changedFields(input) });
    return row;
  });
}

async function endBelegung(tx: DbOrTx, actor: Principal, projektId: string, current: BelegungRow, bis: string) {
  if (current.bis) throw conflict("bereits_beendet");
  const [row] = await tx.update(belegung).set({ bis }).where(eq(belegung.id, current.id)).returning();
  await writeAudit(tx, actor, { entitaet: "belegung", entitaetId: current.id, projektId, aktion: "aendern", changes: ["bis"] });
  return row;
}

/**
 * The tenant moves out without a successor (empty flat, or leaving Mieterstrom). Ends the tenancy and the Zähler's
 * running contract on the same day. A missing start date or an end before the start is refused by the period checks.
 */
export function beendeBelegung(db: Db, actor: Principal, projektId: string, belegungId: string, bis: string) {
  return db.transaction(async (tx) => {
    const current = await findInProjekt(tx, projektId, belegungId);
    const row = await endBelegung(tx, actor, projektId, current, bis);
    await endRunningStromvertrag(tx, actor, projektId, current.zaehlerId, bis);
    return row;
  });
}

/**
 * Tenant change in one transaction: the running tenancy and contract end on `bis`, the new tenant gets a tenancy from
 * `neu.von` and a new contract with the standard conditions copied. The estimated consumption carries over from the
 * ended contract, because it describes the flat. Nothing is deleted, so the history stays visible.
 */
export function mieterwechsel(db: Db, actor: Principal, projektId: string, zaehlerId: string, input: MieterwechselInput) {
  return db.transaction(async (tx) => {
    await lockZaehler(tx, projektId, zaehlerId);
    const [running] = await tx
      .select(getTableColumns(belegung))
      .from(belegung)
      .where(and(eq(belegung.zaehlerId, zaehlerId), isNull(belegung.bis)))
      .for("update");
    if (!running) throw conflict("kein_mieter");

    const beendet = await endBelegung(tx, actor, projektId, running, input.bis);
    const vertragBeendet = await endRunningStromvertrag(tx, actor, projektId, zaehlerId, input.bis);
    const neu = await insertBelegung(tx, actor, projektId, zaehlerId, input.neu);
    const vertragNeu = await insertStromvertrag(tx, actor, projektId, {
      zaehlerId,
      belegungId: neu.id,
      von: input.neu.von,
      verbrauchGeschaetztKwh: vertragBeendet?.verbrauchGeschaetztKwh ?? null,
    });
    return { beendet, neu, vertragBeendet, vertragNeu };
  });
}
