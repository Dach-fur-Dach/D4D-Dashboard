import { Router } from "express";
import { claimsOf } from "../auth/principal";
import type { Deps } from "../deps";
import { notFound } from "../http/errors";
import { allowPublic } from "../http/guards";
import { rateLimit } from "../http/middleware";
import { acceptEinladung, previewEinladung } from "../services/einladung";
import { einladungToken } from "../validation/inputs";

function tokenParam(value: unknown): string {
  const parsed = einladungToken.safeParse(value);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

/** The registration flow. The landlord signs up with Supabase first, then accepts with their new session. */
export function einladungRoutes({ db, guards }: Deps): Router {
  const router = Router();
  const limited = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });

  router.get("/einladungen/:token", allowPublic, limited, async (req, res) => {
    res.json(await previewEinladung(db, tokenParam(req.params.token)));
  });

  // The limiter runs first, so requests with bad tokens count too.
  router.post("/einladungen/:token/annehmen", limited, guards.requireSignedIn(), async (req, res) => {
    res.status(201).json(await acceptEinladung(db, claimsOf(req), tokenParam(req.params.token)));
  });

  return router;
}
