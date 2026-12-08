import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Router } from "express";
import { principalOf } from "../auth/principal";
import type { Deps } from "../deps";
import { forbidden } from "../http/errors";
import { allowPublic } from "../http/guards";
import { createConfirmations } from "../mcp/confirm";
import { createMcpServer, type ToolLimits } from "../mcp/server";
import { createTokenBuckets } from "../http/rate-limit";

/** Claude connection for D4D staff (docs/MCP.md). Stateless: every POST gets a fresh server and transport, no sessions. */
export function mcpRoutes({ config, db, guards }: Deps): Router {
  const router = Router();
  // Outlives the per-request servers: a preview and its confirmation arrive in two separate requests.
  const confirmations = createConfirmations();
  // Same limits as the REST routes: the invitation sends an email (strict policy), the installation report is 3 a minute.
  const maxKeys = config.RATE_LIMIT_MAX_KEYS;
  const toolLimits: ToolLimits = {
    invite_kunde: createTokenBuckets({ max: config.RATE_LIMIT_STRICT_MAX, windowMs: config.RATE_LIMIT_STRICT_WINDOW_SECONDS * 1000, maxKeys }),
    melde_installation: createTokenBuckets({ max: 3, windowMs: 60 * 1000, maxKeys }),
  };

  router.post("/mcp", guards.requireRole("admin"), async (req, res) => {
    const admin = principalOf(req);
    if (admin.role !== "admin") throw forbidden();
    const server = createMcpServer({ db, config, admin, log: req.log, confirmations, toolLimits });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  // No server-sent event stream and no sessions to end: clients expect 405 here, not 404. Answers before any auth on purpose.
  router.all("/mcp", allowPublic, (_req, res) => {
    res.set("allow", "POST").sendStatus(405);
  });

  return router;
}
