import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { HttpError } from "./errors";
import { routePattern, type Logger } from "./logger";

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

/** An incoming id is trusted only in this shape, so it cannot inject into log lines or response headers. */
const SAFE_REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

function requestId(incoming: string | undefined): string {
  return incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
}

/** One JSON line per request with the route pattern and the role. No URL, headers or personal data. */
export function requestLog(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const reqId = requestId(req.get("x-request-id"));
    res.setHeader("X-Request-Id", reqId);
    req.log = logger.child({ reqId });
    const started = performance.now();
    res.on("finish", () => {
      req.log.info(
        {
          method: req.method,
          route: routePattern(req),
          status: res.statusCode,
          durationMs: Math.round(performance.now() - started),
          role: req.principal?.role,
        },
        "request",
      );
    });
    next();
  };
}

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
