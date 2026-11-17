import express, { type Express } from "express";
import type { VerifyToken } from "./auth/token";
import type { Config } from "./config";
import type { Db } from "./db/client";
import type { Deps } from "./deps";
import { errorHandler, notFound } from "./http/errors";
import { allowPublic, createGuards, projektAccess } from "./http/guards";
import { cors, requestLog, securityHeaders } from "./http/middleware";
import { adminRoutes } from "./routes/admin";
import { demoRoutes } from "./routes/demo";
import { einladungRoutes } from "./routes/einladung";
import { kundeRoutes } from "./routes/kunde";
import { projektRoutes } from "./routes/projekt";

/** Order on every request: CORS, headers, logging, body parsing, then per route: authentication, role, ownership, validation, handler. */
export function createApp(config: Config, db: Db, verifyToken: VerifyToken): Express {
  const deps: Deps = { config, db, guards: createGuards(db, verifyToken), projektAccess: projektAccess(db) };

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY);
  app.use(cors(config.WEB_ORIGIN), securityHeaders, requestLog);
  app.use(express.json({ limit: "100kb" }));

  app.get("/health", allowPublic, (_req, res) => {
    res.json({ ok: true });
  });

  const api = express.Router();
  api.use(kundeRoutes(deps), projektRoutes(deps), adminRoutes(deps), einladungRoutes(deps));
  if (config.DEMO_LOGINS) api.use(demoRoutes(deps));
  app.use("/api", api);

  app.use(() => {
    throw notFound();
  });
  app.use(errorHandler);
  return app;
}
