import express, { type Express } from "express";
import type { VerifyToken } from "./auth/token";
import type { Config } from "./config";
import type { Db } from "./db/client";
import type { Deps } from "./deps";
import { errorHandler, notFound } from "./http/errors";
import { allowPublic, createGuards, projektAccess } from "./http/guards";
import { createLogger, type Logger } from "./http/logger";
import { cors, requestLog, securityHeaders } from "./http/middleware";
import { rateLimits } from "./http/rate-limit";
import { API_PREFIX, buildOpenApiDocument } from "./openapi/document";
import { adminRoutes } from "./routes/admin";
import { anmeldungRoutes } from "./routes/anmeldung";
import { demoRoutes } from "./routes/demo";
import { docsRoutes } from "./routes/docs";
import { FEHLERMELDUNG_PATH, fehlermeldungRoutes } from "./routes/fehlermeldung";
import { kundeRoutes } from "./routes/kunde";
import { mcpRoutes } from "./routes/mcp";
import { projektRoutes } from "./routes/projekt";

/** Order on every request: logging with the request id, CORS, headers, body parsing, rate limit (API router only), then per route: authentication, role, ownership, validation, handler. */
export function createApp(
  config: Config,
  db: Db,
  verifyToken: VerifyToken,
  logger: Logger = createLogger(config.LOG_LEVEL),
): Express {
  const deps: Deps = { config, db, guards: createGuards(db, verifyToken), projektAccess: projektAccess(db) };

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.TRUST_PROXY);
  app.use(requestLog(logger), cors(config.WEB_ORIGIN), securityHeaders);
  const json = express.json({ limit: "100kb" });
  // The bug report parses its own larger body after authentication, so an anonymous caller never gets 6 MB parsed.
  app.use((req, res, next) => (req.path.toLowerCase().replace(/\/+$/, "").endsWith(FEHLERMELDUNG_PATH) ? next() : json(req, res, next)));

  app.get("/health", allowPublic, (_req, res) => {
    res.json({ ok: true });
  });

  const api = express.Router();
  api.use(rateLimits(config, verifyToken));
  api.use(anmeldungRoutes(deps), kundeRoutes(deps), projektRoutes(deps), adminRoutes(deps), fehlermeldungRoutes(deps));
  if (config.DEMO_LOGINS) api.use(demoRoutes(deps));
  if (config.MCP_ENABLED) api.use(mcpRoutes(deps));
  api.use(docsRoutes(buildOpenApiDocument({ demoLogins: config.DEMO_LOGINS })));
  app.use(API_PREFIX, api);
  // Unversioned alias for clients built before /api/v1 (the deployed web app). Deprecated, see docs/API.md.
  app.use("/api", api);

  app.use(() => {
    throw notFound();
  });
  app.use(errorHandler);
  return app;
}
