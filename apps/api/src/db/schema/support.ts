import { sql } from "drizzle-orm";
import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { id } from "./columns";
import { auditAktion, auditEntitaet, auditSource, userRole } from "./enums";

/**
 * Append-only (trigger blocks UPDATE, DELETE, TRUNCATE). No foreign keys on purpose: entries must outlive the rows they describe,
 * and the actor's email is copied so it survives account deletion.
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    entitaet: auditEntitaet("entitaet").notNull(),
    entitaetId: uuid("entitaet_id").notNull(),
    projektId: uuid("projekt_id"),
    aktion: auditAktion("aktion").notNull(),
    actorUserId: uuid("actor_user_id"),
    actorEmail: text("actor_email").notNull(),
    actorRole: userRole("actor_role").notNull(),
    changes: text("changes").array().notNull().default(sql`'{}'::text[]`),
    source: auditSource("source").notNull().default("web"),
  },
  (t) => [
    index("audit_log_entitaet_idx").on(t.entitaet, t.entitaetId, t.at.desc()),
    index("audit_log_projekt_idx").on(t.projektId, t.at.desc()),
  ],
).enableRLS();
