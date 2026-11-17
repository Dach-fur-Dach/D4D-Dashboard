import { sql } from "drizzle-orm";
import { check, foreignKey, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { authUsers } from "./auth";
import { createdAt, id } from "./columns";
import { auditAktion, auditEntitaet, userRole } from "./enums";
import { kunde } from "./kunde";
import { projekt } from "./projekt";

/**
 * Invitation to a Kunde, not to a Projekt: one landlord has one login for all buildings.
 * Only the SHA-256 hash of the token is stored. Acceptance must be one atomic UPDATE ... WHERE accepted_at IS NULL AND expires_at > now().
 */
export const einladung = pgTable(
  "einladung",
  {
    id: id(),
    kundeId: uuid("kunde_id")
      .notNull()
      .references(() => kunde.id, { onDelete: "cascade" }),
    projektId: uuid("projekt_id"),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => authUsers.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.projektId, t.kundeId], foreignColumns: [projekt.id, projekt.kundeId], name: "einladung_projekt_same_kunde_fk" }),
    index("einladung_kunde_id_idx").on(t.kundeId),
    index("einladung_projekt_kunde_idx").on(t.projektId, t.kundeId),
    uniqueIndex("einladung_one_open_per_kunde").on(t.kundeId).where(sql`${t.acceptedAt} IS NULL AND ${t.revokedAt} IS NULL`),
    check("einladung_token_hash_sha256", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check("einladung_email_lowercase", sql`${t.email} = lower(${t.email}) AND ${t.email} ~ '^[^@\\s]+@[^@\\s]+$'`),
    check("einladung_expiry_after_creation", sql`${t.expiresAt} > ${t.createdAt}`),
    check("einladung_not_accepted_and_revoked", sql`${t.acceptedAt} IS NULL OR ${t.revokedAt} IS NULL`),
  ],
).enableRLS();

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
  },
  (t) => [
    index("audit_log_entitaet_idx").on(t.entitaet, t.entitaetId, t.at.desc()),
    index("audit_log_projekt_idx").on(t.projektId, t.at.desc()),
  ],
).enableRLS();
