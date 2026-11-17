import { Router } from "express";
import { kundeOf, principalOf } from "../auth/principal";
import type { Deps } from "../deps";
import { getKunde, updateKunde } from "../services/kunde";
import { listProjekteOfKunde } from "../services/projekt";
import { kundeSelfUpdateInput } from "../validation/inputs";

/** The signed-in landlord. Every query is scoped by the session's kundeId, never by an id from the request. */
export function kundeRoutes({ db, guards }: Deps): Router {
  const router = Router();
  const { requireRole } = guards;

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
