import { and, asc, eq, getTableColumns, isNull, sql } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { TokenClaims } from "../auth/token";
import type { Db, Tx } from "../db/client";
import { kunde, profile, projekt } from "../db/schema";
import { conflict, forbidden, notFound } from "../http/errors";
import { changedFields } from "../validation/fields";
import type { KundeCreateInput, KundeUpdateInput } from "../validation/inputs";
import { writeAudit } from "./audit";

export const { userId: _userId, ...kundeColumns } = getTableColumns(kunde);

/** Whether the landlord has a login yet. Derived, never stored. "keine_einladung" keeps the name the web contract already uses. */
export const kontoStatus = sql<"aktiv" | "keine_einladung">`case when ${kunde.userId} is not null then 'aktiv' else 'keine_einladung' end`;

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
      projektCount: sql<number>`(select count(*)::int from ${projekt} p where p.kunde_id = ${kunde}.id)`,
    })
    .from(kunde)
    .orderBy(asc(kunde.nachname), asc(kunde.vorname));
}

/** Inside the caller's transaction, so a Kunde can be created together with their first Projekt. */
export async function insertKunde(tx: Tx, actor: Principal, input: KundeCreateInput) {
  const [row] = await tx.insert(kunde).values(input).returning(kundeColumns);
  await writeAudit(tx, actor, { entitaet: "kunde", entitaetId: row.id, projektId: null, aktion: "anlegen", changes: changedFields(input) });
  return row;
}

export function createKunde(db: Db, actor: Principal, input: KundeCreateInput) {
  return db.transaction((tx) => insertKunde(tx, actor, input));
}

export function updateKunde(db: Db, actor: Principal, kundeId: string, input: KundeUpdateInput) {
  return db.transaction(async (tx) => {
    const [row] = await tx.update(kunde).set(input).where(eq(kunde.id, kundeId)).returning(kundeColumns);
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "kunde", entitaetId: kundeId, projektId: null, aktion: "aendern", changes: changedFields(input) });
    return row;
  });
}

/**
 * First sign-in of a landlord: links the Supabase user to the Kunde whose email matches the user's confirmed email, once.
 * Email and confirmation are read from auth.users through a database function (migration 0006), never from the token: user_metadata is writable by the user.
 * An unknown email and an already linked Kunde look the same, so addresses cannot be probed.
 */
export function linkKundeByEmail(db: Db, claims: TokenClaims) {
  return db.transaction(async (tx) => {
    // Fails closed: an unconfirmed email never claims a Kunde, whatever the Supabase dashboard settings are.
    const result = await tx.execute<{ email: string | null }>(sql`SELECT public.login_confirmed_email(${claims.userId}::uuid) AS email`);
    const email = result.rows[0]?.email;
    if (!email) throw forbidden();
    const [existing] = await tx.select({ userId: profile.userId }).from(profile).where(eq(profile.userId, claims.userId));
    if (existing) throw conflict("bereits_registriert");

    const [target] = await tx
      .select({ id: kunde.id })
      .from(kunde)
      .where(and(sql`lower(${kunde.email}) = ${email}`, isNull(kunde.userId)))
      .for("update");
    if (!target) throw notFound();

    const created = await tx.insert(profile).values({ userId: claims.userId, role: "kunde" }).onConflictDoNothing().returning({ userId: profile.userId });
    if (created.length === 0) throw conflict("bereits_registriert");
    await tx.update(kunde).set({ userId: claims.userId }).where(eq(kunde.id, target.id));

    const actor: Principal = { ...claims, role: "kunde", kundeId: target.id };
    await writeAudit(tx, actor, { entitaet: "kunde", entitaetId: target.id, projektId: null, aktion: "aendern", changes: ["userId"] });
    return { kundeId: target.id };
  });
}
