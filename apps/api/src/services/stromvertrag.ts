import { and, asc, eq, getTableColumns, isNotNull, isNull } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db, DbOrTx } from "../db/client";
import { belegung, projekt, stromvertrag, zaehler } from "../db/schema";
import { conflict, notFound } from "../http/errors";
import { changedFields } from "../validation/fields";
import type { StromvertragCreateInput, StromvertragUpdateInput } from "../validation/inputs";
import { writeAudit } from "./audit";

const ANONYMISIERT = "anonymisiert";

/**
 * A contract row plus what the contract table shows next to it: the meter's label and Wohnung, and the tenant.
 * `mieter` is null for a contract with the owner (no Belegung).
 */
const listColumns = {
  ...getTableColumns(stromvertrag),
  zaehlerBezeichnung: zaehler.bezeichnung,
  wohnungId: zaehler.wohnungId,
  mieter: { vorname: belegung.vorname, nachname: belegung.nachname, rechnungsadresse: belegung.rechnungsadresse, anonymisiertAt: belegung.anonymisiertAt },
};

export function listStromvertraege(db: Db, projektId: string) {
  return db
    .select(listColumns)
    .from(stromvertrag)
    .innerJoin(zaehler, eq(zaehler.id, stromvertrag.zaehlerId))
    .leftJoin(belegung, eq(belegung.id, stromvertrag.belegungId))
    .where(eq(zaehler.projektId, projektId))
    .orderBy(asc(zaehler.bezeichnung), asc(stromvertrag.von));
}

/** Locks the contract row, so two concurrent changes to one contract are applied one after the other. */
async function findInProjekt(tx: DbOrTx, projektId: string, vertragId: string) {
  const [row] = await tx
    .select({ id: stromvertrag.id, bis: stromvertrag.bis, belegungId: stromvertrag.belegungId })
    .from(stromvertrag)
    .innerJoin(zaehler, eq(zaehler.id, stromvertrag.zaehlerId))
    .where(and(eq(stromvertrag.id, vertragId), eq(zaehler.projektId, projektId)))
    .for("update", { of: stromvertrag });
  if (!row) throw notFound();
  return row;
}

/** The standard conditions a new contract copies (decided 2026-12-03). Also proves the Zähler is in the Projekt. */
async function standardKonditionen(tx: DbOrTx, projektId: string, zaehlerId: string) {
  const [row] = await tx
    .select({
      serviceModell: projekt.serviceModell,
      grundgebuehr: projekt.grundgebuehrDefault,
      pvArbeitspreis: projekt.pvArbeitspreisDefault,
      reststrompreis: projekt.reststrompreisDefault,
    })
    .from(zaehler)
    .innerJoin(projekt, eq(projekt.id, zaehler.projektId))
    .where(and(eq(zaehler.id, zaehlerId), eq(zaehler.projektId, projektId)));
  if (!row) throw notFound();
  return row;
}

/** The composite key stromvertrag_belegung_same_zaehler_fk rejects a Belegung of another Zähler. */
export function createStromvertrag(db: Db, actor: Principal, projektId: string, input: StromvertragCreateInput) {
  return db.transaction(async (tx) => {
    const defaults = await standardKonditionen(tx, projektId, input.zaehlerId);
    const [row] = await tx.insert(stromvertrag).values({ ...defaults, ...stripUndefined(input), zaehlerId: input.zaehlerId }).returning();
    await writeAudit(tx, actor, { entitaet: "stromvertrag", entitaetId: row.id, projektId, aktion: "anlegen", changes: changedFields(input) });
    return row;
  });
}

export function updateStromvertrag(db: Db, actor: Principal, projektId: string, vertragId: string, input: StromvertragUpdateInput) {
  return db.transaction(async (tx) => {
    await findInProjekt(tx, projektId, vertragId);
    const [row] = await tx.update(stromvertrag).set(input).where(eq(stromvertrag.id, vertragId)).returning();
    await writeAudit(tx, actor, { entitaet: "stromvertrag", entitaetId: vertragId, projektId, aktion: "aendern", changes: changedFields(input) });
    return row;
  });
}

/**
 * Erasure for tenants means anonymising (decided 2026-11-10). The tenant's data lives on the Belegung, so this anonymises
 * the ended contract's Belegung. Only ended contracts and tenancies qualify; an owner contract has nothing to anonymise.
 */
export function anonymiseStromvertrag(db: Db, actor: Principal, projektId: string, vertragId: string) {
  return db.transaction(async (tx) => {
    const current = await findInProjekt(tx, projektId, vertragId);
    if (!current.bis) throw conflict("vertrag_laeuft_noch");
    if (!current.belegungId) throw conflict("kein_mieter");
    const [tenancy] = await tx
      .select({ bis: belegung.bis, anonymisiertAt: belegung.anonymisiertAt })
      .from(belegung)
      .where(eq(belegung.id, current.belegungId))
      .for("update");
    if (!tenancy.bis) throw conflict("vertrag_laeuft_noch");
    if (tenancy.anonymisiertAt) throw conflict("anonymisiert");
    const [row] = await tx
      .update(belegung)
      .set({ vorname: ANONYMISIERT, nachname: ANONYMISIERT, email: null, rechnungsadresse: null, anonymisiertAt: new Date() })
      .where(and(eq(belegung.id, current.belegungId), isNotNull(belegung.bis), isNull(belegung.anonymisiertAt)))
      .returning();
    await writeAudit(tx, actor, {
      entitaet: "belegung",
      entitaetId: row.id,
      projektId,
      aktion: "aendern",
      changes: ["vorname", "nachname", "email", "rechnungsadresse", "anonymisiertAt"],
    });
    return row;
  });
}

/** Keeps the standard condition when a field is left out, while an explicit null still clears it. */
function stripUndefined<T extends Record<string, unknown>>(input: T): Partial<T> {
  return Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) as Partial<T>;
}
