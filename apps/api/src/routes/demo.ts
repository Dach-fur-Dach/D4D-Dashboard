import { Router } from "express";
import { z } from "zod";
import { signLocalToken } from "../auth/token";
import type { Deps } from "../deps";
import { DEMO_PERSONAS } from "../db/demo-personas";
import { allowPublic } from "../http/guards";
import { rateLimit } from "../http/middleware";

export const demoLoginInput = z.object({ persona: z.enum(["admin", "mueller", "berger"]) }).strict();

/**
 * One-click sign-in for the three seeded demo users, so the team can follow the data without Supabase.
 * Mounted only when DEMO_LOGINS=true, which the config refuses in production. Tokens look like Supabase access tokens.
 */
export function demoRoutes({ config }: Deps): Router {
  const router = Router();

  router.get("/demo/personas", allowPublic, (_req, res) => {
    res.json(Object.entries(DEMO_PERSONAS).map(([key, p]) => ({ persona: key, label: p.label, email: p.email, role: p.role })));
  });

  router.post("/demo/login", allowPublic, rateLimit({ windowMs: 60 * 1000, max: 20 }), async (req, res) => {
    const persona = DEMO_PERSONAS[demoLoginInput.parse(req.body).persona];
    const accessToken = await signLocalToken(config, { userId: persona.userId, email: persona.email, aal2: persona.role === "admin" });
    res.json({ accessToken, tokenType: "bearer", expiresIn: 3600 });
  });

  return router;
}
