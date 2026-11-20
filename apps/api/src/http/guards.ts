import { and, eq } from "drizzle-orm";
import type { RequestHandler } from "express";
import { z } from "zod";
import { loadPrincipal, principalOf, type Role } from "../auth/principal";
import type { TokenClaims, VerifyToken } from "../auth/token";
import type { Db } from "../db/client";
import { projekt } from "../db/schema";
import { forbidden, HttpError, notFound, unauthorized } from "./errors";

/** Marks a route as public on purpose. scripts/check-routes.sh accepts it in place of requireRole(). */
export const allowPublic: RequestHandler = (_req, _res, next) => next();

export function createGuards(db: Db, verifyToken: VerifyToken) {
  async function authenticate(authorization: string | undefined): Promise<TokenClaims> {
    const match = /^Bearer (\S+)$/.exec(authorization ?? "");
    if (!match) throw unauthorized();
    try {
      return await verifyToken(match[1]);
    } catch {
      throw unauthorized();
    }
  }

  return {
    /** Signed in and holding one of the roles. Admins additionally need a session that passed MFA. */
    requireRole:
      (...roles: Role[]): RequestHandler =>
      async (req, _res, next) => {
        const claims = await authenticate(req.get("authorization"));
        const principal = await loadPrincipal(db, claims);
        if (!principal || !roles.includes(principal.role)) {
          console.warn(`authz denied: role=${principal?.role ?? "none"} path=${req.baseUrl}${(req.route as { path?: string } | undefined)?.path ?? ""}`);
          throw forbidden();
        }
        if (principal.role === "admin" && !principal.aal2) throw new HttpError(403, "mfa_required");
        req.claims = claims;
        req.principal = principal;
        next();
      },
    /** Signed in, no role needed. Only for linking a new login to its Kunde, before a profile exists. */
    requireSignedIn: (): RequestHandler => async (req, _res, next) => {
      req.claims = await authenticate(req.get("authorization"));
      next();
    },
  };
}

const projektIdParam = z.string().uuid();

/**
 * Runs after requireRole(). A kunde reaches only its own Projekt; anything else is a 404, so ids cannot be probed.
 * Child resources must still filter by req.projektId.
 */
export function projektAccess(db: Db): RequestHandler {
  return async (req, _res, next) => {
    const parsed = projektIdParam.safeParse(req.params.projektId);
    if (!parsed.success) throw notFound();
    const principal = principalOf(req);
    const scope =
      principal.role === "admin"
        ? eq(projekt.id, parsed.data)
        : and(eq(projekt.id, parsed.data), eq(projekt.kundeId, principal.kundeId));
    const [row] = await db.select({ id: projekt.id }).from(projekt).where(scope).limit(1);
    if (!row) throw notFound();
    req.projektId = row.id;
    next();
  };
}
