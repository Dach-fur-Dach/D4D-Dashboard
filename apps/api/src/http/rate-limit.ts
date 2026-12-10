import { isIPv6 } from "node:net";
import type { Request, RequestHandler } from "express";
import type { VerifyToken } from "../auth/token";
import type { Config } from "../config";
import { HttpError } from "./errors";

export interface BucketOptions {
  max: number;
  windowMs: number;
  /** Upper bound on tracked clients. Beyond it, new clients share one overflow bucket. */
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
  let lastSweep = -Infinity;

  function tokensAt(bucket: { tokens: number; at: number }, t: number): number {
    return Math.min(max, bucket.tokens + (t - bucket.at) * perMs);
  }

  /**
   * Evicting a drained bucket would hand its client a full one, so a client spraying fresh IPs could reset itself.
   * At the cap only refilled buckets are dropped; if none is, new clients share one bucket until the next sweep.
   */
  function slotFor(key: string, t: number): string {
    if (buckets.has(key) || buckets.size < maxKeys) return key;
    if (t - lastSweep >= SWEEP_THROTTLE_MS) sweep();
    return buckets.size < maxKeys ? key : OVERFLOW_KEY;
  }

  function take(requestedKey: string): Decision {
    const t = now();
    const key = slotFor(requestedKey, t);
    const existing = buckets.get(key);
    let tokens = existing ? tokensAt(existing, t) : max;
    const allowed = tokens >= 1;
    if (allowed) tokens -= 1;
    buckets.set(key, { tokens, at: t });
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
    lastSweep = t;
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

const OVERFLOW_KEY = "overflow";
/** Bounds the cost of sweeping at the cap: at most one pass over the map per second. */
const SWEEP_THROTTLE_MS = 1000;

export type Policy = "strict" | "docs" | "api";

/**
 * Account linking and the login status probe for emails, the demo login mints tokens, the sign-in record writes rows,
 * a password change tries a password, an invitation and a login code send an email: all get the strict policy.
 */
const STRICT_ROUTES = new Set(["POST /anmeldung/status", "POST /anmeldung/code", "POST /konto/verknuepfen", "POST /konto/anmeldung", "POST /konto/passwort", "POST /demo/login", "POST /fehlermeldungen"]);
const STRICT_PATTERNS = [/^POST \/admin\/kunden\/[^/]+\/einladen$/];
const DOCS_ROUTES = new Set(["GET /openapi.json", "GET /docs"]);

/** Express matches routes case-insensitively and with an optional trailing slash, so the policy lookup must too. */
export function policyFor(method: string, path: string): Policy {
  const route = `${method} ${path.toLowerCase().replace(/\/+$/, "")}`;
  if (STRICT_ROUTES.has(route) || STRICT_PATTERNS.some((p) => p.test(route))) return "strict";
  if (DOCS_ROUTES.has(route)) return "docs";
  return "api";
}

/** IPv6 clients usually hold a whole /64, so they are keyed by that prefix. IPv4 and IPv4-mapped addresses stay as they are. */
export function clientIp(ip: string): string {
  const address = ip.split("%")[0];
  if (!isIPv6(address) || address.includes(".")) return address;
  const [head, tail = ""] = address.split("::");
  const headParts = head ? head.split(":") : [];
  const tailParts = address.includes("::") && tail ? tail.split(":") : [];
  const groups = [...headParts, ...Array<string>(8 - headParts.length - tailParts.length).fill("0"), ...tailParts];
  return `${groups.slice(0, 4).join(":")}::/64`;
}

/** The verified user id, or undefined. Unverified claims are never used, so nobody can drain another user's bucket. */
async function verifiedUserId(req: Request, verifyToken: VerifyToken): Promise<string | undefined> {
  const match = /^Bearer (\S+)$/.exec(req.get("authorization") ?? "");
  if (!match) return undefined;
  try {
    return (await verifyToken(match[1])).userId;
  } catch {
    return undefined;
  }
}

/**
 * Buckets to charge: the user when signed in, else the IP (which honours TRUST_PROXY only).
 * The strict policy charges the IP as well, so several accounts behind one client cannot multiply its limit.
 */
async function clientKeys(req: Request, policy: Policy, verifyToken: VerifyToken): Promise<string[]> {
  const ipKey = `ip:${clientIp(req.ip ?? "unknown")}`;
  const userId = await verifiedUserId(req, verifyToken);
  if (!userId) return [ipKey];
  return policy === "strict" ? [`user:${userId}`, ipKey] : [`user:${userId}`];
}

function mostRestrictive(decisions: Decision[]): Decision {
  const refused = decisions.find((d) => !d.allowed);
  if (refused) return refused;
  return decisions.reduce((a, b) => (b.remaining < a.remaining ? b : a));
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
    // The router is mounted at /api/v1 and /api; an unmatched /api/v1 request falls through to the alias and would pay twice.
    if (res.locals.rateLimited) {
      next();
      return;
    }
    res.locals.rateLimited = true;
    const policy = policyFor(req.method, req.path);
    const buckets = policies[policy];
    const decision = mostRestrictive((await clientKeys(req, policy, verifyToken)).map((key) => buckets.take(key)));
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
