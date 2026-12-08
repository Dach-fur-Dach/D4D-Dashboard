import { Router } from "express";
import { principalOf, projektIdOf } from "../auth/principal";
import type { Deps } from "../deps";
import { notFound } from "../http/errors";
import {
  deleteZaehlerstand,
  erstelleAbrechnungen,
  getAbrechnungDetail,
  getAbrechnungUebersicht,
  importZaehlerstaende,
  saveZaehlerstand,
  setAbrechnungZaehler,
  updateAbrechnungslauf,
} from "../services/abrechnungslauf";
import { getAbrechnungsbereitschaft, withBereitschaft } from "../services/abrechnungsbereitschaft";
import { listAllAudit, listAuditForProjekt, pageAllAudit, pageAuditForProjekt } from "../services/audit";
import { inviteKunde } from "../services/einladung";
import { createKunde, getKunde, listKunden, updateKunde } from "../services/kunde";
import { createProjekt, createProjektMitKunde, deleteProjekt, listAllProjekte, pageAllProjekte } from "../services/projekt";
import { getAdminUebersicht } from "../services/uebersicht";
import { uuid } from "../validation/fields";
import {
  abrechnungsJahr,
  abrechnungslaufInput,
  abrechnungUebersichtQuery,
  abrechnungZaehlerInput,
  abrechnungErstellenInput,
  auditListQuery,
  einladungInput,
  kundeAdminUpdateInput,
  kundeCreateInput,
  projektCreateInput,
  projektMitKundeCreateInput,
  zaehlerstandCreateInput,
  zaehlerstandImportInput,
} from "../validation/inputs";
import { pageRequestOf } from "../validation/pagination";

function idParam(value: unknown): string {
  const parsed = uuid.safeParse(value);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

function jahrParam(value: unknown): number {
  const parsed = abrechnungsJahr.safeParse(value);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

/** D4D staff only. requireRole("admin") also demands an MFA-verified session. */
export function adminRoutes({ config, db, guards, projektAccess }: Deps): Router {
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

  // Strict rate limit (rate-limit.ts): every call sends an email through Supabase.
  router.post("/admin/kunden/:kundeId/einladen", requireRole("admin"), async (req, res) => {
    einladungInput.parse(req.body ?? {});
    res.json(await inviteKunde(db, config, principalOf(req), idParam(req.params.kundeId)));
  });

  router.post("/admin/kunden/:kundeId/projekte", requireRole("admin"), async (req, res) => {
    const kundeId = idParam(req.params.kundeId);
    res.status(201).json(await createProjekt(db, principalOf(req), kundeId, projektCreateInput.parse(req.body)));
  });

  /* ---------- Projekte ---------- */

  router.post("/admin/projekte", requireRole("admin"), async (req, res) => {
    res.status(201).json(await createProjektMitKunde(db, principalOf(req), projektMitKundeCreateInput.parse(req.body)));
  });

  router.get("/admin/projekte", requireRole("admin"), async (req, res) => {
    const page = pageRequestOf(req.query);
    if (!page) {
      res.json(await withBereitschaft(db, await listAllProjekte(db)));
      return;
    }
    const { items, nextCursor } = await pageAllProjekte(db, page);
    res.json({ items: await withBereitschaft(db, items), nextCursor });
  });

  router.delete("/admin/projekte/:projektId", requireRole("admin"), projektAccess, async (req, res) => {
    await deleteProjekt(db, principalOf(req), projektIdOf(req));
    res.status(204).end();
  });

  router.get("/admin/uebersicht", requireRole("admin"), async (_req, res) => {
    res.json(await getAdminUebersicht(db));
  });

  router.get("/admin/projekte/:projektId/audit", requireRole("admin"), projektAccess, async (req, res) => {
    const page = pageRequestOf(req.query);
    res.json(page ? await pageAuditForProjekt(db, projektIdOf(req), page) : await listAuditForProjekt(db, projektIdOf(req)));
  });

  router.get("/admin/projekte/:projektId/abrechnungsbereitschaft", requireRole("admin"), projektAccess, async (req, res) => {
    const result = await getAbrechnungsbereitschaft(db, projektIdOf(req));
    if (!result) throw notFound();
    res.json(result);
  });

  /* ---------- Abrechnung ---------- */

  router.get("/admin/abrechnung", requireRole("admin"), async (req, res) => {
    res.json(await getAbrechnungUebersicht(db, abrechnungUebersichtQuery.parse(req.query).jahr));
  });

  const JAHR = "/admin/projekte/:projektId/abrechnung/:jahr";

  router.get(JAHR, requireRole("admin"), projektAccess, async (req, res) => {
    res.json(await getAbrechnungDetail(db, projektIdOf(req), jahrParam(req.params.jahr)));
  });

  router.patch(JAHR, requireRole("admin"), projektAccess, async (req, res) => {
    const input = abrechnungslaufInput.parse(req.body);
    res.json(await updateAbrechnungslauf(db, principalOf(req), projektIdOf(req), jahrParam(req.params.jahr), input));
  });

  router.put(`${JAHR}/zaehler/:zaehlerId`, requireRole("admin"), projektAccess, async (req, res) => {
    const input = abrechnungZaehlerInput.parse(req.body);
    res.json(await setAbrechnungZaehler(db, principalOf(req), projektIdOf(req), jahrParam(req.params.jahr), idParam(req.params.zaehlerId), input));
  });

  router.post(`${JAHR}/erstellen`, requireRole("admin"), projektAccess, async (req, res) => {
    abrechnungErstellenInput.parse(req.body ?? {});
    res.status(201).json(await erstelleAbrechnungen(db, principalOf(req), projektIdOf(req), jahrParam(req.params.jahr)));
  });

  router.post("/admin/projekte/:projektId/zaehlerstaende", requireRole("admin"), projektAccess, async (req, res) => {
    res.status(201).json(await saveZaehlerstand(db, principalOf(req), projektIdOf(req), zaehlerstandCreateInput.parse(req.body)));
  });

  router.post("/admin/projekte/:projektId/zaehlerstaende/import", requireRole("admin"), projektAccess, async (req, res) => {
    res.json(await importZaehlerstaende(db, principalOf(req), projektIdOf(req), zaehlerstandImportInput.parse(req.body)));
  });

  router.delete("/admin/projekte/:projektId/zaehlerstaende/:standId", requireRole("admin"), projektAccess, async (req, res) => {
    await deleteZaehlerstand(db, principalOf(req), projektIdOf(req), idParam(req.params.standId));
    res.status(204).end();
  });

  /* ---------- Protokoll ---------- */

  router.get("/admin/audit", requireRole("admin"), async (req, res) => {
    const filter = auditListQuery.parse(req.query);
    const page = pageRequestOf(req.query);
    res.json(page ? await pageAllAudit(db, filter, page) : await listAllAudit(db, filter));
  });

  return router;
}
