import { and, desc, eq, getTableColumns } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db, DbOrTx } from "../db/client";
import { auditLog } from "../db/schema";
import type { PageRequest } from "../validation/pagination";
import { olderThan, sortKeyOf, toPage } from "./page";

type AuditEntry = Pick<typeof auditLog.$inferInsert, "entitaet" | "entitaetId" | "projektId" | "aktion" | "changes">;

/** Call inside the same transaction as the change, so a change is never stored without its entry. */
export async function writeAudit(tx: DbOrTx, actor: Principal, entry: AuditEntry): Promise<void> {
  await tx.insert(auditLog).values({
    ...entry,
    actorUserId: actor.userId,
    actorEmail: actor.email ?? "unbekannt",
    actorRole: actor.role,
  });
}

const newestFirst = [desc(auditLog.at), desc(auditLog.id)];

/** Unpaginated callers get the newest 200, as before pagination existed. */
export function listAuditForProjekt(db: Db, projektId: string) {
  return db.select().from(auditLog).where(eq(auditLog.projektId, projektId)).orderBy(...newestFirst).limit(200);
}

export async function pageAuditForProjekt(db: Db, projektId: string, page: PageRequest) {
  const rows = await db
    .select({ ...getTableColumns(auditLog), sortKey: sortKeyOf(auditLog.at) })
    .from(auditLog)
    .where(and(eq(auditLog.projektId, projektId), olderThan(auditLog.at, auditLog.id, page.cursor)))
    .orderBy(...newestFirst)
    .limit(page.limit + 1);
  return toPage(rows, page.limit);
}
