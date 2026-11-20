import { Router } from "express";
import { allowPublic } from "../http/guards";
import { DOCS_CSP, DOCS_HTML } from "../openapi/docs-page";

/** Public on purpose: the document describes routes, not data, and every route it lists keeps its own guard. */
export function docsRoutes(openApiDocument: object): Router {
  const router = Router();

  router.get("/openapi.json", allowPublic, (_req, res) => {
    res.json(openApiDocument);
  });

  router.get("/docs", allowPublic, (_req, res) => {
    res.setHeader("Content-Security-Policy", DOCS_CSP);
    res.type("html").send(DOCS_HTML);
  });

  return router;
}
