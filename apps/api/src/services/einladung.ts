import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { TokenClaims } from "../auth/token";
import type { Db } from "../db/client";
import { einladung, kunde, profile, projekt } from "../db/schema";
import { conflict, forbidden, notFound } from "../http/errors";
import type { EinladungCreateInput } from "../validation/inputs";
import { writeAudit } from "./audit";

const VALID_DAYS = 7;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const isOpen = and(isNull(einladung.acceptedAt), isNull(einladung.revokedAt), gt(einladung.expiresAt, sql`now()`));

/** Columns safe to show admins. The token hash never leaves the database. */
const publicColumns = {
  id: einladung.id,
  kundeId: einladung.kundeId,
  projektId: einladung.projektId,
  email: einladung.email,
  expiresAt: einladung.expiresAt,
  acceptedAt: einladung.acceptedAt,
  revokedAt: einladung.revokedAt,
  createdAt: einladung.createdAt,
};

export function listEinladungen(db: Db) {
  return db
    .select({ ...publicColumns, kundeName: sql<string>`coalesce(${kunde.firma}, ${kunde.vorname} || ' ' || ${kunde.nachname})` })
    .from(einladung)
    .innerJoin(kunde, eq(kunde.id, einladung.kundeId))
    .orderBy(desc(einladung.createdAt))
    .limit(200);
}

/**
 * Revokes the open invitation of the Kunde (one link at a time) and issues a new one.
 * The plain token is returned once, for the admin to send. Only its hash is stored.
 */
export function createEinladung(db: Db, actor: Principal, kundeId: string, input: EinladungCreateInput) {
  return db.transaction(async (tx) => {
    const [target] = await tx.select({ email: kunde.email, userId: kunde.userId }).from(kunde).where(eq(kunde.id, kundeId)).for("update");
    if (!target) throw notFound();
    if (target.userId) throw conflict("bereits_registriert");
    await tx.update(einladung).set({ revokedAt: new Date() }).where(and(eq(einladung.kundeId, kundeId), isNull(einladung.acceptedAt), isNull(einladung.revokedAt)));
    const token = randomBytes(32).toString("base64url");
    const [row] = await tx
      .insert(einladung)
      .values({
        kundeId,
        projektId: input.projektId ?? null,
        email: input.email ?? target.email.toLowerCase(),
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + VALID_DAYS * 24 * 60 * 60 * 1000),
        createdBy: actor.userId,
      })
      .returning(publicColumns);
    await writeAudit(tx, actor, { entitaet: "einladung", entitaetId: row.id, projektId: row.projektId, aktion: "anlegen", changes: ["email", "projektId"] });
    return { ...row, token };
  });
}

export function revokeEinladung(db: Db, actor: Principal, einladungId: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(einladung)
      .set({ revokedAt: new Date() })
      .where(and(eq(einladung.id, einladungId), isNull(einladung.acceptedAt), isNull(einladung.revokedAt)))
      .returning(publicColumns);
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "einladung", entitaetId: row.id, projektId: row.projektId, aktion: "aendern", changes: ["revokedAt"] });
    return row;
  });
}

/** What the registration page may learn before sign-up. Unknown, used, revoked and expired tokens all look the same. */
export async function previewEinladung(db: Db, token: string) {
  const [row] = await db
    .select({ email: einladung.email, vorname: kunde.vorname, nachname: kunde.nachname, projektname: projekt.projektname })
    .from(einladung)
    .innerJoin(kunde, eq(kunde.id, einladung.kundeId))
    .leftJoin(projekt, eq(projekt.id, einladung.projektId))
    .where(and(eq(einladung.tokenHash, hashToken(token)), isOpen));
  if (!row) throw notFound();
  return row;
}

/**
 * Links a freshly signed-up Supabase user to the invited Kunde. The sign-up email must match the invitation,
 * which binds Google sign-in to the invited address too. Single use: the UPDATE claims the invitation atomically.
 */
export function acceptEinladung(db: Db, claims: TokenClaims, token: string) {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select({ userId: profile.userId }).from(profile).where(eq(profile.userId, claims.userId));
    if (existing) throw conflict("bereits_registriert");

    const [invite] = await tx
      .select({ id: einladung.id, email: einladung.email })
      .from(einladung)
      .where(and(eq(einladung.tokenHash, hashToken(token)), isOpen))
      .for("update");
    if (!invite) throw notFound();
    if (!claims.email || claims.email !== invite.email) throw forbidden();

    const [claimed] = await tx
      .update(einladung)
      .set({ acceptedAt: new Date() })
      .where(and(eq(einladung.id, invite.id), isOpen))
      .returning({ kundeId: einladung.kundeId, projektId: einladung.projektId });
    if (!claimed) throw notFound();

    await tx.insert(profile).values({ userId: claims.userId, role: "kunde" });
    const [linked] = await tx
      .update(kunde)
      .set({ userId: claims.userId })
      .where(and(eq(kunde.id, claimed.kundeId), isNull(kunde.userId)))
      .returning({ id: kunde.id });
    if (!linked) throw conflict("bereits_registriert");

    const actor: Principal = { ...claims, role: "kunde", kundeId: linked.id };
    await writeAudit(tx, actor, { entitaet: "einladung", entitaetId: invite.id, projektId: claimed.projektId, aktion: "aendern", changes: ["acceptedAt"] });
    await writeAudit(tx, actor, { entitaet: "kunde", entitaetId: linked.id, projektId: null, aktion: "aendern", changes: ["userId"] });
    return { kundeId: linked.id };
  });
}
