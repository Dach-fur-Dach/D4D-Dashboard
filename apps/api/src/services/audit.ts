import { desc, eq } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db, DbOrTx } from "../db/client";
import { auditLog } from "../db/schema";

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

export function listAuditForProjekt(db: Db, projektId: string) {
  return db.select().from(auditLog).where(eq(auditLog.projektId, projektId)).orderBy(desc(auditLog.at)).limit(200);
}
