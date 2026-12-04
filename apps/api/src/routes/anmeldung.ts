import { Router } from "express";
import type { Deps } from "../deps";
import { allowPublic } from "../http/guards";
import { createTokenBuckets } from "../http/rate-limit";
import { anmeldeStatus, sendAnmeldeCode } from "../services/anmeldung";
import { anmeldungEmailInput } from "../validation/inputs";

const CODES_PER_EMAIL = 5;
const CODE_WINDOW_MS = 60 * 60 * 1000;

/**
 * The two steps before a session exists, so both are public. The IP is limited by the strict policy (rate-limit.ts);
 * codes are also limited per email, so nobody can flood one inbox from many addresses.
 */
export function anmeldungRoutes({ config, db }: Deps): Router {
  const router = Router();
  const codesPerEmail = createTokenBuckets({ max: CODES_PER_EMAIL, windowMs: CODE_WINDOW_MS, maxKeys: config.RATE_LIMIT_MAX_KEYS });
  setInterval(() => codesPerEmail.sweep(), CODE_WINDOW_MS).unref();

  router.post("/anmeldung/status", allowPublic, async (req, res) => {
    const { email } = anmeldungEmailInput.parse(req.body);
    res.json({ status: await anmeldeStatus(db, email) });
  });

  router.post("/anmeldung/code", allowPublic, async (req, res) => {
    const { email } = anmeldungEmailInput.parse(req.body);
    await sendAnmeldeCode(db, config, email, () => codesPerEmail.take(email).allowed);
    res.sendStatus(204);
  });

  return router;
}
