import { AsyncLocalStorage } from "node:async_hooks";
import { and, desc, eq, getTableColumns, gt, or, sql, type SQL } from "drizzle-orm";
import type { Principal, Role } from "../auth/principal";
import type { Db, DbOrTx } from "../db/client";
import { auditLog, kunde, projekt } from "../db/schema";
import type { PageRequest } from "../validation/pagination";
import { olderThan, sortKeyOf, toPage } from "./page";

type AuditEntry = Pick<typeof auditLog.$inferInsert, "entitaet" | "entitaetId" | "projektId" | "aktion" | "changes">;

const claudeContext = new AsyncLocalStorage<true>();

/** Runs a change from the Claude connection: every audit entry written inside it gets source "claude", with no service signature changed. */
export function asClaude<T>(run: () => Promise<T>): Promise<T> {
  return claudeContext.run(true, run);
}

/** Call inside the same transaction as the change, so a change is never stored without its entry. */
export async function writeAudit(tx: DbOrTx, actor: Principal, entry: AuditEntry): Promise<void> {
  await tx.insert(auditLog).values({
    ...entry,
    actorUserId: actor.userId,
    actorEmail: actor.email ?? "unbekannt",
    actorRole: actor.role,
    source: claudeContext.getStore() ? "claude" : "web",
  });
}

/**
 * The token's session id is not stored anywhere (audit_log has no column for it), so one session is approximated by
 * one sign-in entry per user within this window. The web calls the route once, right after a sign-in.
 */
const SIGN_IN_DEDUPE_WINDOW = sql`interval '30 minutes'`;

/** Records a sign-in unless the same user already has one within the window. Returns whether a row was written. */
export function recordSignIn(db: Db, actor: Principal): Promise<boolean> {
  return db.transaction(async (tx) => {
    // Serialises parallel calls of one user, so two tabs signing in at once still write one row.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`anmeldung:${actor.userId}`}))`);
    const [recent] = await tx
      .select({ id: auditLog.id })
      .from(auditLog)
      .where(
        and(eq(auditLog.entitaet, "anmeldung"), eq(auditLog.entitaetId, actor.userId), gt(auditLog.at, sql`now() - ${SIGN_IN_DEDUPE_WINDOW}`)),
      )
      .limit(1);
    if (recent) return false;
    await writeAudit(tx, actor, { entitaet: "anmeldung", entitaetId: actor.userId, projektId: null, aktion: "anmelden", changes: [] });
    return true;
  });
}

const newestFirst = [desc(auditLog.at), desc(auditLog.id)];

/** Entries of the Projekt itself, changes to its landlord's Kunde record and the landlord's sign-ins. */
async function projektScope(db: Db, projektId: string): Promise<SQL | undefined> {
  const [owner] = await db
    .select({ kundeId: kunde.id, userId: kunde.userId })
    .from(projekt)
    .innerJoin(kunde, eq(kunde.id, projekt.kundeId))
    .where(eq(projekt.id, projektId))
    .limit(1);
  return or(
    eq(auditLog.projektId, projektId),
    owner ? and(eq(auditLog.entitaet, "kunde"), eq(auditLog.entitaetId, owner.kundeId)) : undefined,
    owner?.userId ? and(eq(auditLog.entitaet, "anmeldung"), eq(auditLog.entitaetId, owner.userId)) : undefined,
  );
}

/** Unpaginated callers get the newest 200, as before pagination existed. */
export async function listAuditForProjekt(db: Db, projektId: string) {
  return db.select().from(auditLog).where(await projektScope(db, projektId)).orderBy(...newestFirst).limit(200);
}

export async function pageAuditForProjekt(db: Db, projektId: string, page: PageRequest) {
  return pageAudit(db, await projektScope(db, projektId), page);
}

export type AuditFilter = { actorRole?: Role };

const filterOf = (filter: AuditFilter) => (filter.actorRole ? eq(auditLog.actorRole, filter.actorRole) : undefined);

/** Every entry across the portal, newest 200 first. */
export function listAllAudit(db: Db, filter: AuditFilter) {
  return db.select().from(auditLog).where(filterOf(filter)).orderBy(...newestFirst).limit(200);
}

export function pageAllAudit(db: Db, filter: AuditFilter, page: PageRequest) {
  return pageAudit(db, filterOf(filter), page);
}

async function pageAudit(db: Db, scope: SQL | undefined, page: PageRequest) {
  const rows = await db
    .select({ ...getTableColumns(auditLog), sortKey: sortKeyOf(auditLog.at) })
    .from(auditLog)
    .where(and(scope, olderThan(auditLog.at, auditLog.id, page.cursor)))
    .orderBy(...newestFirst)
    .limit(page.limit + 1);
  return toPage(rows, page.limit);
}

export type LastChange = { at: string; actorEmail: string; actorRole: Role };

/**
 * The newest entry in the same scope as projektScope(), for list rows. One indexed LIMIT 1 per part instead of an OR,
 * so each part uses its own index. Outer columns are written as ${projekt}.col: ${projekt.col} would render a bare
 * column name that Postgres resolves to audit_log (#40).
 */
export const lastChangeOfProjekt = sql<LastChange | null>`(
  select json_build_object('at', newest.at, 'actorEmail', newest.actor_email, 'actorRole', newest.actor_role)
  from (
    (select at, id, actor_email, actor_role from ${auditLog}
      where projekt_id = ${projekt}.id order by at desc, id desc limit 1)
    union all
    (select at, id, actor_email, actor_role from ${auditLog}
      where entitaet = 'kunde' and entitaet_id = ${projekt}.kunde_id order by at desc, id desc limit 1)
    union all
    (select at, id, actor_email, actor_role from ${auditLog}
      where entitaet = 'anmeldung'
        and entitaet_id = (select owner.user_id from ${kunde} owner where owner.id = ${projekt}.kunde_id)
      order by at desc, id desc limit 1)
  ) newest
  order by newest.at desc, newest.id desc
  limit 1
)`;
