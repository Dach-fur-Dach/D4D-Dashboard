import { Router } from "express";
import { claimsOf, kundeOf, principalOf } from "../auth/principal";
import type { Deps } from "../deps";
import { rateLimit } from "../http/middleware";
import { recordSignIn } from "../services/audit";
import { getKunde, linkKundeByEmail, updateKunde } from "../services/kunde";
import { changeOwnPassword } from "../services/passwort";
import { listProjekteOfKunde } from "../services/projekt";
import { kundeSelfUpdateInput, passwortAenderungInput } from "../validation/inputs";

/** The signed-in landlord. Every query is scoped by the session's kundeId, never by an id from the request. */
export function kundeRoutes({ config, db, guards }: Deps): Router {
  const router = Router();
  const { requireRole } = guards;

  // Before a profile exists, so only a valid session is required. Limited because it probes for matching emails.
  router.post("/konto/verknuepfen", rateLimit({ windowMs: 15 * 60 * 1000, max: 30 }), guards.requireSignedIn(), async (req, res) => {
    res.status(201).json(await linkKundeByEmail(db, claimsOf(req)));
  });

  // Called once by the web right after a sign-in (after TOTP for admins). Repeated calls within one session write nothing.
  router.post("/konto/anmeldung", requireRole("kunde", "admin"), async (req, res) => {
    await recordSignIn(db, principalOf(req));
    res.sendStatus(204);
  });

  // The current password is checked here, not in the browser: a stolen session token alone must not set a new one.
  router.post("/konto/passwort", requireRole("kunde", "admin"), async (req, res) => {
    await changeOwnPassword(db, config, principalOf(req), passwortAenderungInput.parse(req.body));
    res.sendStatus(204);
  });

  router.get("/me", requireRole("kunde", "admin"), async (req, res) => {
    const p = principalOf(req);
    const profil = p.role === "kunde" ? await getKunde(db, p.kundeId) : null;
    res.json({ userId: p.userId, email: p.email, role: p.role, mfa: p.aal2, kunde: profil });
  });

  router.get("/kunde", requireRole("kunde"), async (req, res) => {
    res.json(await getKunde(db, kundeOf(req).kundeId));
  });

  router.patch("/kunde", requireRole("kunde"), async (req, res) => {
    const p = kundeOf(req);
    res.json(await updateKunde(db, p, p.kundeId, kundeSelfUpdateInput.parse(req.body)));
  });

  router.get("/projekte", requireRole("kunde"), async (req, res) => {
    res.json(await listProjekteOfKunde(db, kundeOf(req).kundeId));
  });

  return router;
}
