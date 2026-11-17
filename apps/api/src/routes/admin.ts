import { Router } from "express";
import { principalOf, projektIdOf } from "../auth/principal";
import type { Deps } from "../deps";
import { notFound } from "../http/errors";
import { listAuditForProjekt } from "../services/audit";
import { createEinladung, listEinladungen, revokeEinladung } from "../services/einladung";
import { createKunde, getKunde, listKunden, updateKunde } from "../services/kunde";
import { createProjekt, getProjektIntern, listAllProjekte, upsertProjektIntern } from "../services/projekt";
import { uuid } from "../validation/fields";
import { einladungCreateInput, kundeCreateInput, kundeAdminUpdateInput, projektCreateInput, projektInternInput } from "../validation/inputs";

function idParam(value: unknown): string {
  const parsed = uuid.safeParse(value);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

/** D4D staff only. requireRole("admin") also demands an MFA-verified session. */
export function adminRoutes({ db, guards, projektAccess }: Deps): Router {
  const router = Router();
  const { requireRole } = guards;

  /* ---------- Kunden ---------- */

  router.get("/admin/kunden", requireRole("admin"), async (_req, res) => {
    res.json(await listKunden(db));
  });

  router.post("/admin/kunden", requireRole("admin"), async (req, res) => {
    res.status(201).json(await createKunde(db, principalOf(req), kundeCreateInput.parse(req.body)));
  });

  router.get("/admin/kunden/:kundeId", requireRole("admin"), async (req, res) => {
    res.json(await getKunde(db, idParam(req.params.kundeId)));
  });

  router.patch("/admin/kunden/:kundeId", requireRole("admin"), async (req, res) => {
    res.json(await updateKunde(db, principalOf(req), idParam(req.params.kundeId), kundeAdminUpdateInput.parse(req.body)));
  });

  router.post("/admin/kunden/:kundeId/projekte", requireRole("admin"), async (req, res) => {
    const kundeId = idParam(req.params.kundeId);
    await getKunde(db, kundeId);
    res.status(201).json(await createProjekt(db, principalOf(req), kundeId, projektCreateInput.parse(req.body)));
  });

  router.post("/admin/kunden/:kundeId/einladungen", requireRole("admin"), async (req, res) => {
    const input = einladungCreateInput.parse(req.body);
    res.status(201).json(await createEinladung(db, principalOf(req), idParam(req.params.kundeId), input));
  });

  /* ---------- Projekte ---------- */

  router.get("/admin/projekte", requireRole("admin"), async (_req, res) => {
    res.json(await listAllProjekte(db));
  });

  router.get("/admin/projekte/:projektId/intern", requireRole("admin"), projektAccess, async (req, res) => {
    res.json(await getProjektIntern(db, projektIdOf(req)));
  });

  router.put("/admin/projekte/:projektId/intern", requireRole("admin"), projektAccess, async (req, res) => {
    res.json(await upsertProjektIntern(db, principalOf(req), projektIdOf(req), projektInternInput.parse(req.body)));
  });

  router.get("/admin/projekte/:projektId/audit", requireRole("admin"), projektAccess, async (req, res) => {
    res.json(await listAuditForProjekt(db, projektIdOf(req)));
  });

  /* ---------- Einladungen ---------- */

  router.get("/admin/einladungen", requireRole("admin"), async (_req, res) => {
    res.json(await listEinladungen(db));
  });

  router.post("/admin/einladungen/:einladungId/widerrufen", requireRole("admin"), async (req, res) => {
    res.json(await revokeEinladung(db, principalOf(req), idParam(req.params.einladungId)));
  });

  return router;
}
