import { berechneAbschlag } from "@d4d/shared";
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

/** Every contract of the Projekt, ended ones included, so the history per Zähler stays visible. */
export function listStromvertraege(db: Db, projektId: string) {
  return db
    .select(listColumns)
    .from(stromvertrag)
    .innerJoin(zaehler, eq(zaehler.id, stromvertrag.zaehlerId))
    .leftJoin(belegung, eq(belegung.id, stromvertrag.belegungId))
    .where(eq(zaehler.projektId, projektId))
    .orderBy(asc(zaehler.bezeichnung), asc(stromvertrag.von));
}

type VertragRow = typeof stromvertrag.$inferSelect;
type Preise = Pick<VertragRow, "pvArbeitspreis" | "reststrompreis" | "grundgebuehr">;
const PREIS_FELDER = ["pvArbeitspreis", "reststrompreis", "grundgebuehr"] as const;
/** The contract fields berechneAbschlag reads; the PV share comes from the Projekt. */
const ABSCHLAG_FELDER = [...PREIS_FELDER, "verbrauchGeschaetztKwh"] as const;

/** Locks the contract row, so two concurrent changes to one contract are applied one after the other. */
async function findInProjekt(tx: DbOrTx, projektId: string, vertragId: string): Promise<VertragRow> {
  const [row] = await tx
    .select(getTableColumns(stromvertrag))
    .from(stromvertrag)
    .innerJoin(zaehler, eq(zaehler.id, stromvertrag.zaehlerId))
    .where(and(eq(stromvertrag.id, vertragId), eq(zaehler.projektId, projektId)))
    .for("update", { of: stromvertrag });
  if (!row) throw notFound();
  return row;
}

/**
 * The standard conditions a new contract copies (decided 2026-12-03) and the PV share of the Abschlag formula.
 * Also proves the Zähler is in the Projekt.
 */
async function konditionenFor(tx: DbOrTx, projektId: string, zaehlerId: string) {
  const [row] = await tx
    .select({
      serviceModell: projekt.serviceModell,
      grundgebuehr: projekt.grundgebuehrDefault,
      pvArbeitspreis: projekt.pvArbeitspreisDefault,
      reststrompreis: projekt.reststrompreisDefault,
      pvAnteil: projekt.pvAnteilPrognose,
    })
    .from(zaehler)
    .innerJoin(projekt, eq(projekt.id, zaehler.projektId))
    .where(and(eq(zaehler.id, zaehlerId), eq(zaehler.projektId, projektId)));
  if (!row) throw notFound();
  const { pvAnteil, serviceModell, ...preise } = row;
  const standard: Preise = preise;
  return { pvAnteil, serviceModell, standard };
}

/** The formula's proposal, or null while the consumption, a price or the Projekt's PV share is missing. */
export function abschlagAus(v: Preise & Pick<VertragRow, "verbrauchGeschaetztKwh">, pvAnteil: number | null): number | null {
  const { verbrauchGeschaetztKwh, pvArbeitspreis, reststrompreis, grundgebuehr } = v;
  if (verbrauchGeschaetztKwh === null || pvArbeitspreis === null || reststrompreis === null || grundgebuehr === null || pvAnteil === null) {
    return null;
  }
  return berechneAbschlag({ verbrauchKwh: verbrauchGeschaetztKwh, pvArbeitspreis, reststrompreis, grundgebuehr, pvAnteil });
}

/** Without preiseAbweichend a contract keeps the prices it copied: a price that differs is refused, not dropped silently. */
function assertPreiseGesperrt(given: Partial<Preise>, gesperrt: Preise) {
  if (PREIS_FELDER.some((k) => given[k] !== undefined && given[k] !== gesperrt[k])) throw conflict("preise_gesperrt");
}

/**
 * Inserts a contract with the standard conditions copied and the Abschlag calculated. An Abschlag sent without
 * abschlagManuell counts as typed by hand. The composite key stromvertrag_belegung_same_zaehler_fk rejects a Belegung of
 * another Zähler, the partial unique index a second running contract.
 */
export async function insertStromvertrag(tx: DbOrTx, actor: Principal, projektId: string, input: StromvertragCreateInput) {
  const { pvAnteil, serviceModell, standard } = await konditionenFor(tx, projektId, input.zaehlerId);
  const given = stripUndefined(input);
  if (!given.preiseAbweichend) assertPreiseGesperrt(given, standard);
  const abschlagManuell = given.abschlagManuell ?? (given.monatlicherAbschlag !== undefined && given.monatlicherAbschlag !== null);
  const values = {
    serviceModell,
    ...standard,
    verbrauchGeschaetztKwh: null,
    monatlicherAbschlag: null,
    ...given,
    zaehlerId: input.zaehlerId,
    abschlagManuell,
  };
  if (!abschlagManuell) values.monatlicherAbschlag = abschlagAus(values, pvAnteil);
  const [row] = await tx.insert(stromvertrag).values(values).returning();
  await writeAudit(tx, actor, { entitaet: "stromvertrag", entitaetId: row.id, projektId, aktion: "anlegen", changes: changedFields(given) });
  return row;
}

export function createStromvertrag(db: Db, actor: Principal, projektId: string, input: StromvertragCreateInput) {
  return db.transaction((tx) => insertStromvertrag(tx, actor, projektId, input));
}

/** The fields of a PATCH that differ from the row, so a form that sends everything changes only what was edited. */
function realChanges(current: VertragRow, input: StromvertragUpdateInput): Partial<VertragRow> {
  const changed = Object.entries(input).filter(([k, v]) => v !== undefined && v !== current[k as keyof VertragRow]);
  return Object.fromEntries(changed);
}

/**
 * Prices stay the copied values unless preiseAbweichend is set; switching it off copies the current standard conditions
 * again. Without abschlagManuell the Abschlag follows the formula whenever one of its inputs changes, and a sent Abschlag
 * makes it manual; a manual Abschlag is never recalculated. Changing the standard conditions alone never touches a contract.
 */
export function updateStromvertrag(db: Db, actor: Principal, projektId: string, vertragId: string, input: StromvertragUpdateInput) {
  return db.transaction(async (tx) => {
    const current = await findInProjekt(tx, projektId, vertragId);
    const { pvAnteil, standard } = await konditionenFor(tx, projektId, current.zaehlerId);
    const changes = realChanges(current, input);
    assertKundeBehaeltUnterschrift(actor, current, changes);

    const preiseAbweichend = changes.preiseAbweichend ?? current.preiseAbweichend;
    const zurueckZumStandard = current.preiseAbweichend && !preiseAbweichend;
    if (!preiseAbweichend) assertPreiseGesperrt(changes, zurueckZumStandard ? standard : current);
    if (zurueckZumStandard) Object.assign(changes, standard);

    const abschlagManuell = changes.abschlagManuell ?? (changes.monatlicherAbschlag !== undefined ? true : current.abschlagManuell);
    if (abschlagManuell !== current.abschlagManuell) changes.abschlagManuell = abschlagManuell;
    if (!abschlagManuell) {
      delete changes.monatlicherAbschlag;
      const formelBetroffen = current.abschlagManuell || ABSCHLAG_FELDER.some((k) => k in changes);
      if (formelBetroffen) changes.monatlicherAbschlag = abschlagAus({ ...current, ...changes }, pvAnteil);
    }

    if (Object.keys(changes).length === 0) return current;
    const [row] = await tx.update(stromvertrag).set(changes).where(eq(stromvertrag.id, vertragId)).returning();
    await writeAudit(tx, actor, { entitaet: "stromvertrag", entitaetId: vertragId, projektId, aktion: "aendern", changes: changedFields(changes) });
    return row;
  });
}

/** A signed contract is set back or deleted only by D4D, so a kunde cannot downgrade it first and then delete it. */
function assertKundeBehaeltUnterschrift(actor: Principal, current: VertragRow, changes: Partial<VertragRow>) {
  if (actor.role === "kunde" && current.status === "unterschrieben" && changes.status !== undefined) throw conflict("vertrag_unterschrieben");
}

/**
 * Removes a contract entered by mistake. A kunde may remove only a contract that is not signed yet (and cannot unsign one, see above). The Belegung stays
 * (tenant history); a contract with written invoices is kept by the foreign key and answers 409 in_use.
 */
export function deleteStromvertrag(db: Db, actor: Principal, projektId: string, vertragId: string) {
  return db.transaction(async (tx) => {
    const current = await findInProjekt(tx, projektId, vertragId);
    if (actor.role === "kunde" && current.status === "unterschrieben") throw conflict("vertrag_unterschrieben");
    await tx.delete(stromvertrag).where(eq(stromvertrag.id, vertragId));
    await writeAudit(tx, actor, { entitaet: "stromvertrag", entitaetId: vertragId, projektId, aktion: "loeschen", changes: [] });
  });
}

/**
 * Copies the current standard conditions into every running contract without preiseAbweichend ("für alle übernehmen")
 * and recalculates each Abschlag that was not typed by hand. Returns how many contracts changed.
 */
export function uebernehmeKonditionen(db: Db, actor: Principal, projektId: string) {
  return db.transaction(async (tx) => {
    const [standard] = await tx
      .select({
        grundgebuehr: projekt.grundgebuehrDefault,
        pvArbeitspreis: projekt.pvArbeitspreisDefault,
        reststrompreis: projekt.reststrompreisDefault,
        pvAnteil: projekt.pvAnteilPrognose,
      })
      .from(projekt)
      .where(eq(projekt.id, projektId))
      .for("update");
    if (!standard) throw notFound();
    const { pvAnteil, ...preise } = standard;
    const vertraege = await tx
      .select(getTableColumns(stromvertrag))
      .from(stromvertrag)
      .innerJoin(zaehler, eq(zaehler.id, stromvertrag.zaehlerId))
      .where(and(eq(zaehler.projektId, projektId), isNull(stromvertrag.bis), eq(stromvertrag.preiseAbweichend, false)))
      .for("update", { of: stromvertrag });

    let aktualisiert = 0;
    for (const current of vertraege) {
      const changes: Partial<VertragRow> = Object.fromEntries(PREIS_FELDER.filter((k) => current[k] !== preise[k]).map((k) => [k, preise[k]]));
      if (!current.abschlagManuell) {
        const abschlag = abschlagAus({ ...current, ...changes }, pvAnteil);
        // Null means the Abschlag cannot be computed (no consumption yet): keep the one on file.
        if (abschlag !== null && abschlag !== current.monatlicherAbschlag) changes.monatlicherAbschlag = abschlag;
      }
      if (Object.keys(changes).length === 0) continue;
      await tx.update(stromvertrag).set(changes).where(eq(stromvertrag.id, current.id));
      await writeAudit(tx, actor, { entitaet: "stromvertrag", entitaetId: current.id, projektId, aktion: "aendern", changes: changedFields(changes) });
      aktualisiert++;
    }
    return { aktualisiert };
  });
}

/** Ends the Zähler's running contract on `bis`, whoever the counterparty is. Null when none runs. */
export async function endRunningStromvertrag(tx: DbOrTx, actor: Principal, projektId: string, zaehlerId: string, bis: string) {
  const [row] = await tx
    .update(stromvertrag)
    .set({ bis })
    .where(and(eq(stromvertrag.zaehlerId, zaehlerId), isNull(stromvertrag.bis)))
    .returning();
  if (row) await writeAudit(tx, actor, { entitaet: "stromvertrag", entitaetId: row.id, projektId, aktion: "aendern", changes: ["bis"] });
  return row ?? null;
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
