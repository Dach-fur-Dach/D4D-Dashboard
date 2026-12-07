import { Router } from "express";
import { principalOf, projektIdOf } from "../auth/principal";
import type { Deps } from "../deps";
import { notFound } from "../http/errors";
import { rateLimit } from "../http/middleware";
import { listAbrechnungen } from "../services/abrechnung";
import { beendeBelegung, createBelegung, listBelegungen, mieterwechsel, updateBelegung } from "../services/belegung";
import { getProjekt, meldeInstallation, toKundeProjekt, updateProjekt } from "../services/projekt";
import {
  anonymiseStromvertrag,
  createStromvertrag,
  deleteStromvertrag,
  listStromvertraege,
  uebernehmeKonditionen,
  updateStromvertrag,
} from "../services/stromvertrag";
import { createWohnung, deleteWohnung, listWohnungen, updateWohnung } from "../services/wohnung";
import { createZaehler, deleteZaehler, listZaehler, updateZaehler } from "../services/zaehler";
import { uuid } from "../validation/fields";
import {
  belegungBeendenInput,
  belegungCreateInput,
  belegungUpdateInput,
  installationMeldenInput,
  konditionenUebernehmenInput,
  mieterwechselInput,
  projektAdminUpdateInput,
  projektKundeUpdateInput,
  stromvertragCreateInput,
  stromvertragKundeCreateInput,
  stromvertragKundeUpdateInput,
  stromvertragUpdateInput,
  wohnungInput,
  zaehlerAdminCreateInput,
  zaehlerAdminUpdateInput,
  zaehlerKundeCreateInput,
  zaehlerKundeUpdateInput,
} from "../validation/inputs";

/** A child id that is not a uuid cannot exist, so it gets the same 404 as one from another Projekt. */
function childId(value: unknown): string {
  const parsed = uuid.safeParse(value);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

/**
 * One building and everything in it. Shared by kunde and admin: projektAccess lets a kunde reach only their own
 * Projekt, and every service call filters child rows by that Projekt id.
 */
export function projektRoutes({ db, guards, projektAccess }: Deps): Router {
  const router = Router();
  const { requireRole } = guards;
  const P = "/projekte/:projektId";

  router.get(P, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    const row = await getProjekt(db, projektIdOf(req));
    res.json(principalOf(req).role === "admin" ? row : toKundeProjekt(row));
  });

  router.patch(P, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    const p = principalOf(req);
    if (p.role === "admin") {
      res.json(await updateProjekt(db, p, projektIdOf(req), projektAdminUpdateInput.parse(req.body)));
      return;
    }
    res.json(toKundeProjekt(await updateProjekt(db, p, projektIdOf(req), projektKundeUpdateInput.parse(req.body))));
  });

  /* ---------- Wohnungen ---------- */

  router.get(`${P}/wohnungen`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    res.json(await listWohnungen(db, projektIdOf(req)));
  });

  router.post(`${P}/wohnungen`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    res.status(201).json(await createWohnung(db, principalOf(req), projektIdOf(req), wohnungInput.parse(req.body)));
  });

  router.patch(`${P}/wohnungen/:wohnungId`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    const id = childId(req.params.wohnungId);
    res.json(await updateWohnung(db, principalOf(req), projektIdOf(req), id, wohnungInput.parse(req.body)));
  });

  router.delete(`${P}/wohnungen/:wohnungId`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    await deleteWohnung(db, principalOf(req), projektIdOf(req), childId(req.params.wohnungId));
    res.sendStatus(204);
  });

  /* ---------- Zähler ---------- */

  router.get(`${P}/zaehler`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    res.json(await listZaehler(db, projektIdOf(req)));
  });

  router.post(`${P}/zaehler`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    const p = principalOf(req);
    const input = p.role === "admin" ? zaehlerAdminCreateInput.parse(req.body) : zaehlerKundeCreateInput.parse(req.body);
    res.status(201).json(await createZaehler(db, p, projektIdOf(req), input));
  });

  router.patch(`${P}/zaehler/:zaehlerId`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    const id = childId(req.params.zaehlerId);
    const p = principalOf(req);
    const input = p.role === "admin" ? zaehlerAdminUpdateInput.parse(req.body) : zaehlerKundeUpdateInput.parse(req.body);
    res.json(await updateZaehler(db, p, projektIdOf(req), id, input));
  });

  router.delete(`${P}/zaehler/:zaehlerId`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    await deleteZaehler(db, principalOf(req), projektIdOf(req), childId(req.params.zaehlerId));
    res.sendStatus(204);
  });

  /* ---------- Stromverträge ---------- */

  router.get(`${P}/stromvertraege`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    res.json(await listStromvertraege(db, projektIdOf(req)));
  });

  router.post(`${P}/stromvertraege`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    const p = principalOf(req);
    const input = p.role === "admin" ? stromvertragCreateInput.parse(req.body) : stromvertragKundeCreateInput.parse(req.body);
    res.status(201).json(await createStromvertrag(db, p, projektIdOf(req), input));
  });

  router.patch(`${P}/stromvertraege/:vertragId`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    const id = childId(req.params.vertragId);
    const p = principalOf(req);
    const input = p.role === "admin" ? stromvertragUpdateInput.parse(req.body) : stromvertragKundeUpdateInput.parse(req.body);
    res.json(await updateStromvertrag(db, p, projektIdOf(req), id, input));
  });

  router.delete(`${P}/stromvertraege/:vertragId`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    await deleteStromvertrag(db, principalOf(req), projektIdOf(req), childId(req.params.vertragId));
    res.sendStatus(204);
  });

  router.post(`${P}/konditionen/uebernehmen`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    konditionenUebernehmenInput.parse(req.body);
    res.json(await uebernehmeKonditionen(db, principalOf(req), projektIdOf(req)));
  });

  router.post(`${P}/stromvertraege/:vertragId/anonymisieren`, requireRole("admin"), projektAccess, async (req, res) => {
    res.json(await anonymiseStromvertrag(db, principalOf(req), projektIdOf(req), childId(req.params.vertragId)));
  });

  /* ---------- Belegungen (tenant history per Zähler) ---------- */

  router.get(`${P}/belegungen`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    res.json(await listBelegungen(db, projektIdOf(req)));
  });

  router.post(`${P}/zaehler/:zaehlerId/belegungen`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    const id = childId(req.params.zaehlerId);
    res.status(201).json(await createBelegung(db, principalOf(req), projektIdOf(req), id, belegungCreateInput.parse(req.body)));
  });

  router.patch(`${P}/belegungen/:belegungId`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    const id = childId(req.params.belegungId);
    res.json(await updateBelegung(db, principalOf(req), projektIdOf(req), id, belegungUpdateInput.parse(req.body)));
  });

  router.post(`${P}/belegungen/:belegungId/beenden`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    const id = childId(req.params.belegungId);
    const { bis } = belegungBeendenInput.parse(req.body);
    res.json(await beendeBelegung(db, principalOf(req), projektIdOf(req), id, bis));
  });

  router.post(`${P}/zaehler/:zaehlerId/mieterwechsel`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    const id = childId(req.params.zaehlerId);
    res.status(201).json(await mieterwechsel(db, principalOf(req), projektIdOf(req), id, mieterwechselInput.parse(req.body)));
  });

  /* ---------- Installation (onboarding step 4) ---------- */

  router.post(`${P}/installation/melden`, rateLimit({ windowMs: 60 * 1000, max: 3 }), requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    installationMeldenInput.parse(req.body ?? {});
    const p = principalOf(req);
    const row = await meldeInstallation(db, p, projektIdOf(req));
    res.json(p.role === "admin" ? row : toKundeProjekt(row));
  });

  /* ---------- Abrechnungen ---------- */

  router.get(`${P}/abrechnungen`, requireRole("kunde", "admin"), projektAccess, async (req, res) => {
    res.json(await listAbrechnungen(db, projektIdOf(req), principalOf(req).role));
  });

  return router;
}
