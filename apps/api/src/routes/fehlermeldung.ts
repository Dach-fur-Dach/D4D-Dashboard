import { fehlermeldungSchema } from "@d4d/shared";
import express, { Router } from "express";
import { principalOf } from "../auth/principal";
import type { Deps } from "../deps";
import { sendFehlermeldung } from "../services/fehlermeldung";

/** The only body bigger than 100 kB (a screenshot). app.ts skips the small parser here; this one runs after sign-in. */
export const FEHLERMELDUNG_PATH = "/fehlermeldungen";
const screenshotBody = express.json({ limit: "6mb" });

export function fehlermeldungRoutes({ config, guards }: Deps): Router {
  const router = Router();

  router.post(FEHLERMELDUNG_PATH, guards.requireRole("kunde", "admin"), screenshotBody, async (req, res) => {
    await sendFehlermeldung(config, req.log, principalOf(req), fehlermeldungSchema.parse(req.body));
    res.sendStatus(204);
  });

  return router;
}
