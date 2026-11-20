import type { RequestHandler } from "express";
import { HttpError } from "./errors";

/** Bearer tokens, no cookies: the origin check is enough and credentials are never allowed. */
export function cors(allowedOrigin: string): RequestHandler {
  return (req, res, next) => {
    if (req.headers.origin === allowedOrigin) {
      res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE");
      res.setHeader("Access-Control-Max-Age", "600");
    }
    res.setHeader("Vary", "Origin");
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  };
}

export const securityHeaders: RequestHandler = (_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
};

/** Logs the route pattern, never the concrete path: invitation tokens travel in the URL. No personal data. */
export const requestLog: RequestHandler = (req, res, next) => {
  const started = performance.now();
  res.on("finish", () => {
    const routePath = (req.route as { path?: string } | undefined)?.path;
    const route = routePath ? `${req.baseUrl}${routePath}` : "(unmatched)";
    console.log(`${req.method} ${route} ${res.statusCode} ${Math.round(performance.now() - started)}ms`);
  });
  next();
};

/** In-memory fixed window per client IP. Enough for one API process; a second process needs Redis instead. */
export function rateLimit(options: { windowMs: number; max: number }): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, _res, next) => {
    const now = Date.now();
    const key = req.ip ?? "unknown";
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      if (hits.size > 10_000) hits.clear();
      hits.set(key, { count: 1, resetAt: now + options.windowMs });
    } else if (++entry.count > options.max) {
      throw new HttpError(429, "too_many_requests");
    }
    next();
  };
}
