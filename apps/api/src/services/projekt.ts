import { adressSchluessel } from "@d4d/shared";
import { and, asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db, Tx } from "../db/client";
import { belegung, kunde, projekt, stromvertrag, vertragsstatus, wohnung, zaehler } from "../db/schema";
import { conflict, notFound } from "../http/errors";
import { changedFields } from "../validation/fields";
import type { ProjektCreateInput, ProjektMitKundeCreateInput, ProjektUpdateInput } from "../validation/inputs";
import type { PageRequest } from "../validation/pagination";
import { lastChangeOfProjekt, writeAudit } from "./audit";
import { insertKunde, kontoStatus } from "./kunde";
import { olderThan, sortKeyOf, toPage } from "./page";

// ${projekt}.id, not ${projekt.id}: without a join Drizzle renders the column as a bare "id",
// which Postgres resolves to the subquery's own table and every count becomes 0 (#40).
const counts = {
  wohnungCount: sql<number>`(select count(*)::int from ${wohnung} w where w.projekt_id = ${projekt}.id)`,
  zaehlerCount: sql<number>`(select count(*)::int from ${zaehler} z where z.projekt_id = ${projekt}.id)`,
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

type Vertragsstatus = (typeof vertragsstatus.enumValues)[number];
type JourneyStep = { schritt: number; schrittLabel: string; portalFreigeschaltet: boolean };

/**
 * What a kunde learns about the Vertragsstatus: the journey step the Dashboard shows and whether the portal sections
 * are open. The raw value stays with D4D staff (docs/ARCHITECTURE.md, threat model O4). A Record, so a new status
 * cannot compile until someone decides which kunde step, if any, it shows (docs/DECISIONS.md 2026-11-20).
 */
const JOURNEY: Record<Vertragsstatus, JourneyStep> = {
  beauftragung: { schritt: 1, schrittLabel: "Beauftragung", portalFreigeschaltet: false },
  kickoff: { schritt: 2, schrittLabel: "Kickoff Call", portalFreigeschaltet: false },
  mieterstromvertraege: { schritt: 3, schrittLabel: "Mieterstromverträge", portalFreigeschaltet: false },
  installation: { schritt: 4, schrittLabel: "Installation", portalFreigeschaltet: false },
  kundenportal: { schritt: 5, schrittLabel: "Kundenportal", portalFreigeschaltet: true },
  jahresabrechnung: { schritt: 6, schrittLabel: "Jahresabrechnung", portalFreigeschaltet: true },
};
const NO_STEP = { schritt: null, schrittLabel: null, portalFreigeschaltet: false } as const;

export function journeyOf(status: Vertragsstatus | null) {
  return status === null ? NO_STEP : JOURNEY[status];
}

type ProjektRow = typeof projekt.$inferSelect;

/** Allowlist: a column added to projekt stays hidden from kunden until it is named here. */
export function toKundeProjekt(row: ProjektRow) {
  return {
    id: row.id,
    kundeId: row.kundeId,
    projektname: row.projektname,
    objektStrasse: row.objektStrasse,
    objektHausnummer: row.objektHausnummer,
    objektPlz: row.objektPlz,
    objektOrt: row.objektOrt,
    grundgebuehrDefault: row.grundgebuehrDefault,
    pvArbeitspreisDefault: row.pvArbeitspreisDefault,
    reststrompreisDefault: row.reststrompreisDefault,
    pvAnteilPrognose: row.pvAnteilPrognose,
    oekostrom: row.oekostrom,
    reststromAnbieter: row.reststromAnbieter,
    reststromTarif: row.reststromTarif,
    startdatum: row.startdatum,
    netzbetreiber: row.netzbetreiber,
    kundeNotiz: row.kundeNotiz,
    installationTermin: row.installationTermin,
    installationTodos: row.installationTodos,
    installationGemeldetAt: row.installationGemeldetAt,
    installationStatus: row.installationStatus,
    installationSendungsnummer: row.installationSendungsnummer,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ...journeyOf(row.vertragsstatus),
  };
}

export async function listProjekteOfKunde(db: Db, kundeId: string) {
  const rows = await db.select(summaryColumns).from(projekt).where(eq(projekt.kundeId, kundeId)).orderBy(asc(projekt.createdAt));
  return rows.map(({ vertragsstatus: status, ...rest }) => ({ ...rest, ...journeyOf(status) }));
}

const adminSummaryColumns = { ...summaryColumns, kundeId: kunde.id, ...kundeSummaryColumns, zuletztGeaendert: lastChangeOfProjekt };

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

const SEARCH_LIMIT = 20;

/** Free text over the building and its landlord, at most 20 rows, for the MCP tools (a model's context is small). */
export function searchProjekte(db: Db, text: string | undefined, status: Vertragsstatus | undefined) {
  const pattern = text ? `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : undefined;
  const textMatch = pattern
    ? or(
        ...[projekt.projektname, projekt.objektStrasse, projekt.objektOrt, projekt.objektPlz, kunde.firma, kunde.vorname, kunde.nachname, kunde.email].map(
          (column) => ilike(column, pattern),
        ),
      )
    : undefined;
  return db
    .select({ ...summaryColumns, kundeId: kunde.id, ...kundeSummaryColumns })
    .from(projekt)
    .innerJoin(kunde, eq(kunde.id, projekt.kundeId))
    .where(and(textMatch, status ? eq(projekt.vertragsstatus, status) : undefined))
    .orderBy(desc(projekt.updatedAt), desc(projekt.id))
    .limit(SEARCH_LIMIT);
}

/** Only the projekt table, no joins. */
export async function getProjekt(db: Db, projektId: string) {
  const [row] = await db.select().from(projekt).where(eq(projekt.id, projektId));
  if (!row) throw notFound();
  return row;
}

/** Refuses a second building at the same address for the same landlord. The Kunde row lock serialises concurrent creates. */
async function insertProjekt(tx: Tx, actor: Principal, kundeId: string, input: ProjektCreateInput) {
  const [owner] = await tx.select({ id: kunde.id }).from(kunde).where(eq(kunde.id, kundeId)).for("no key update");
  if (!owner) throw notFound();
  const adresse = adressSchluessel(input.objektStrasse, input.objektHausnummer);
  if (adresse) {
    const vorhandene = await tx
      .select({ strasse: projekt.objektStrasse, hausnummer: projekt.objektHausnummer })
      .from(projekt)
      .where(eq(projekt.kundeId, kundeId));
    if (vorhandene.some((p) => adressSchluessel(p.strasse, p.hausnummer) === adresse)) throw conflict("projekt_doppelt");
  }
  const [row] = await tx.insert(projekt).values({ ...input, kundeId }).returning();
  await writeAudit(tx, actor, { entitaet: "projekt", entitaetId: row.id, projektId: row.id, aktion: "anlegen", changes: changedFields(input) });
  return row;
}

export function createProjekt(db: Db, actor: Principal, kundeId: string, input: ProjektCreateInput) {
  return db.transaction((tx) => insertProjekt(tx, actor, kundeId, input));
}

export function createProjektMitKunde(db: Db, actor: Principal, input: ProjektMitKundeCreateInput) {
  return db.transaction(async (tx) => {
    const neu = await insertKunde(tx, actor, input.kunde);
    return insertProjekt(tx, actor, neu.id, input.projekt);
  });
}

/**
 * Wohnungen and Zähler go with the Projekt (cascade). Stromverträge and Belegungen never do: they are checked here, and the
 * restrict keys on stromvertrag.zaehler_id and belegung.zaehler_id back that up, so tenant history and invoices are never
 * removed by this route.
 */
export function deleteProjekt(db: Db, actor: Principal, projektId: string) {
  return db.transaction(async (tx) => {
    const [vertrag] = await tx
      .select({ id: stromvertrag.id })
      .from(stromvertrag)
      .innerJoin(zaehler, eq(zaehler.id, stromvertrag.zaehlerId))
      .where(eq(zaehler.projektId, projektId))
      .limit(1);
    const [mieter] = await tx
      .select({ id: belegung.id })
      .from(belegung)
      .innerJoin(zaehler, eq(zaehler.id, belegung.zaehlerId))
      .where(eq(zaehler.projektId, projektId))
      .limit(1);
    if (vertrag || mieter) throw conflict("in_use");
    const [row] = await tx.delete(projekt).where(eq(projekt.id, projektId)).returning({ id: projekt.id });
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "projekt", entitaetId: projektId, projektId, aktion: "loeschen", changes: [] });
  });
}

/** "D4D benachrichtigen" in onboarding step 4: stamps the time; a later report moves it forward. */
export function meldeInstallation(db: Db, actor: Principal, projektId: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx.update(projekt).set({ installationGemeldetAt: new Date() }).where(eq(projekt.id, projektId)).returning();
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "projekt", entitaetId: projektId, projektId, aktion: "aendern", changes: ["installationGemeldetAt"] });
    return row;
  });
}

/** Changing the standard conditions here never touches existing contracts: those hold copies (decided 2026-12-03). */
export function updateProjekt(db: Db, actor: Principal, projektId: string, input: ProjektUpdateInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx.update(projekt).set(input).where(eq(projekt.id, projektId)).returning();
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "projekt", entitaetId: projektId, projektId, aktion: "aendern", changes: changedFields(input) });
    return row;
  });
}
