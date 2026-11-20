import { eq } from "drizzle-orm";
import type { Request } from "express";
import type { Db } from "../db/client";
import { kunde, profile } from "../db/schema";
import { forbidden, unauthorized } from "../http/errors";
import type { TokenClaims } from "./token";

export type Role = "kunde" | "admin";

/** The signed-in user after the profile lookup. A kunde principal always carries its own kundeId for query scoping. */
export type Principal = { userId: string; email: string | null; aal2: boolean } & (
  | { role: "admin"; kundeId: null }
  | { role: "kunde"; kundeId: string }
);

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- Express request typing is only extendable through declaration merging into its global namespace.
  namespace Express {
    interface Request {
      claims?: TokenClaims;
      principal?: Principal;
      projektId?: string;
    }
  }
}

/** Returns null when the login has no profile, or a kunde profile has no linked kunde row. */
export async function loadPrincipal(db: Db, claims: TokenClaims): Promise<Principal | null> {
  const [row] = await db
    .select({ role: profile.role, kundeId: kunde.id })
    .from(profile)
    .leftJoin(kunde, eq(kunde.userId, profile.userId))
    .where(eq(profile.userId, claims.userId))
    .limit(1);
  if (!row) return null;
  if (row.role === "admin") return { ...claims, role: "admin", kundeId: null };
  return row.kundeId ? { ...claims, role: "kunde", kundeId: row.kundeId } : null;
}

export function principalOf(req: Request): Principal {
  if (!req.principal) throw unauthorized();
  return req.principal;
}

/** For routes guarded by requireRole("kunde"): narrows the type and fails closed if the guard is missing. */
export function kundeOf(req: Request): Extract<Principal, { role: "kunde" }> {
  const principal = principalOf(req);
  if (principal.role !== "kunde") throw forbidden();
  return principal;
}

export function claimsOf(req: Request): TokenClaims {
  if (!req.claims) throw unauthorized();
  return req.claims;
}

export function projektIdOf(req: Request): string {
  if (!req.projektId) throw new Error("projektAccess middleware missing on this route");
  return req.projektId;
}
