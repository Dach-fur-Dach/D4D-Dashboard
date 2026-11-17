import { asc, eq, getTableColumns, sql } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db } from "../db/client";
import { kunde, projekt } from "../db/schema";
import { notFound } from "../http/errors";
import { changedFields } from "../validation/fields";
import type { KundeCreateInput, KundeUpdateInput } from "../validation/inputs";
import { writeAudit } from "./audit";

const { userId: _userId, ...kundeColumns } = getTableColumns(kunde);

/** Whether the landlord can sign in yet. Derived, never stored. */
export const kontoStatus = sql<"aktiv" | "eingeladen" | "keine_einladung">`case
  when ${kunde.userId} is not null then 'aktiv'
  when exists (
    select 1 from einladung e
    where e.kunde_id = ${kunde.id} and e.accepted_at is null and e.revoked_at is null and e.expires_at > now()
  ) then 'eingeladen'
  else 'keine_einladung' end`;

export async function getKunde(db: Db, kundeId: string) {
  const [row] = await db.select(kundeColumns).from(kunde).where(eq(kunde.id, kundeId));
  if (!row) throw notFound();
  return row;
}

export function listKunden(db: Db) {
  return db
    .select({
      ...kundeColumns,
      konto: kontoStatus,
      projektCount: sql<number>`(select count(*)::int from ${projekt} p where p.kunde_id = ${kunde.id})`,
    })
    .from(kunde)
    .orderBy(asc(kunde.nachname), asc(kunde.vorname));
}

export function createKunde(db: Db, actor: Principal, input: KundeCreateInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(kunde).values(input).returning(kundeColumns);
    await writeAudit(tx, actor, { entitaet: "kunde", entitaetId: row.id, projektId: null, aktion: "anlegen", changes: changedFields(input) });
    return row;
  });
}

export function updateKunde(db: Db, actor: Principal, kundeId: string, input: KundeUpdateInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx.update(kunde).set(input).where(eq(kunde.id, kundeId)).returning(kundeColumns);
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "kunde", entitaetId: kundeId, projektId: null, aktion: "aendern", changes: changedFields(input) });
    return row;
  });
}
