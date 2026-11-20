import type { Request, RequestHandler } from "express";
import type { VerifyToken } from "../auth/token";
import type { Config } from "../config";
import { HttpError } from "./errors";

export interface BucketOptions {
  max: number;
  windowMs: number;
  /** Upper bound on tracked clients. The least recently used one is dropped beyond it. */
  maxKeys: number;
  now?: () => number;
}

export interface Decision {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the bucket is full again. */
  resetSeconds: number;
  /** Seconds until the next request is allowed. */
  retryAfterSeconds: number;
}

/**
 * Token buckets in process memory: up to `max` requests at once, refilled at `max` per window.
 * Each API process limits on its own (docs/API.md Section 4).
 */
export function createTokenBuckets({ max, windowMs, maxKeys, now = Date.now }: BucketOptions) {
  const perMs = max / windowMs;
  const buckets = new Map<string, { tokens: number; at: number }>();

  function tokensAt(bucket: { tokens: number; at: number }, t: number): number {
    return Math.min(max, bucket.tokens + (t - bucket.at) * perMs);
  }

  function take(key: string): Decision {
    const t = now();
    const existing = buckets.get(key);
    let tokens = existing ? tokensAt(existing, t) : max;
    const allowed = tokens >= 1;
    if (allowed) tokens -= 1;
    // Delete and set again so Map order is least recently used first.
    buckets.delete(key);
    buckets.set(key, { tokens, at: t });
    if (buckets.size > maxKeys) buckets.delete(buckets.keys().next().value as string);
    return {
      allowed,
      limit: max,
      remaining: Math.floor(tokens),
      resetSeconds: Math.ceil((max - tokens) / perMs / 1000),
      retryAfterSeconds: Math.max(1, Math.ceil((1 - tokens) / perMs / 1000)),
    };
  }

  /** A full bucket behaves like a missing one, so it can be dropped. */
  function sweep(): void {
    const t = now();
    for (const [key, bucket] of buckets) {
      if (tokensAt(bucket, t) >= max) buckets.delete(key);
    }
  }

  return {
    take,
    sweep,
    get size() {
      return buckets.size;
    },
  };
}

export type Policy = "strict" | "docs" | "api";

/** Account linking probes for emails and the demo login mints tokens, so both get the strict policy. */
const STRICT_ROUTES = new Set(["POST /konto/verknuepfen", "POST /demo/login"]);
const DOCS_ROUTES = new Set(["GET /openapi.json", "GET /docs"]);

/** Express matches routes case-insensitively and with an optional trailing slash, so the policy lookup must too. */
export function policyFor(method: string, path: string): Policy {
  const route = `${method} ${path.toLowerCase().replace(/\/+$/, "")}`;
  if (STRICT_ROUTES.has(route)) return "strict";
  if (DOCS_ROUTES.has(route)) return "docs";
  return "api";
}

/** The verified user id when the bearer token is valid; otherwise the client IP, which honours TRUST_PROXY only. */
async function clientKey(req: Request, verifyToken: VerifyToken): Promise<string> {
  const match = /^Bearer (\S+)$/.exec(req.get("authorization") ?? "");
  if (match) {
    try {
      return `user:${(await verifyToken(match[1])).userId}`;
    } catch {
      // An invalid token counts against the IP, like no token.
    }
  }
  return `ip:${req.ip ?? "unknown"}`;
}

/** Mounted once on the API router, so /api and /api/v1 share the buckets. /health is outside the router and unlimited. */
export function rateLimits(config: Config, verifyToken: VerifyToken): RequestHandler {
  const maxKeys = config.RATE_LIMIT_MAX_KEYS;
  const windowMs = config.RATE_LIMIT_WINDOW_SECONDS * 1000;
  const strictWindowMs = config.RATE_LIMIT_STRICT_WINDOW_SECONDS * 1000;
  const policies: Record<Policy, ReturnType<typeof createTokenBuckets>> = {
    strict: createTokenBuckets({ max: config.RATE_LIMIT_STRICT_MAX, windowMs: strictWindowMs, maxKeys }),
    docs: createTokenBuckets({ max: config.RATE_LIMIT_DOCS_MAX, windowMs, maxKeys }),
    api: createTokenBuckets({ max: config.RATE_LIMIT_API_MAX, windowMs, maxKeys }),
  };
  for (const buckets of Object.values(policies)) {
    setInterval(() => buckets.sweep(), windowMs).unref();
  }

  return async (req, res, next) => {
    const decision = policies[policyFor(req.method, req.path)].take(await clientKey(req, verifyToken));
    res.setHeader("RateLimit-Limit", String(decision.limit));
    res.setHeader("RateLimit-Remaining", String(decision.remaining));
    res.setHeader("RateLimit-Reset", String(decision.resetSeconds));
    if (!decision.allowed) {
      res.setHeader("Retry-After", String(decision.retryAfterSeconds));
      throw new HttpError(429, "rate_limited");
    }
    next();
  };
}
