import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { after, describe, test } from "node:test";
import { createApp } from "../src/app";
import { createTokenVerifier, signLocalToken } from "../src/auth/token";
import { loadConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";
import { clientIp, createTokenBuckets, policyFor } from "../src/http/rate-limit";

const SECRET = "test-secret-test-secret-test-secret-1234";
const { db, pool } = createDb(process.env.DATABASE_URL ?? "");
const servers: Server[] = [];

after(async () => {
  for (const s of servers) s.close();
  await pool.end();
});

/** Each call builds its own app, so every scenario starts with empty buckets. */
function startApi(env: Record<string, string>) {
  const config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: process.env.DATABASE_URL,
    SUPABASE_JWT_SECRET: SECRET,
    DEMO_LOGINS: "true",
    ...env,
  });
  const server = createApp(config, db, createTokenVerifier(config)).listen(0);
  servers.push(server);
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    config,
    call: (method: string, path: string, headers: Record<string, string> = {}) => fetch(`${origin}${path}`, { method, headers }),
  };
}

async function tokenOf(persona: keyof typeof DEMO_PERSONAS, config: ReturnType<typeof loadConfig>) {
  const { userId, email, role } = DEMO_PERSONAS[persona];
  return `Bearer ${await signLocalToken(config, { userId, email, aal2: role === "admin" })}`;
}

describe("token buckets", () => {
  test("allow max requests, then deny with Retry-After until a token refills", () => {
    let now = 0;
    const buckets = createTokenBuckets({ max: 2, windowMs: 1000, maxKeys: 10, now: () => now });
    assert.equal(buckets.take("a").allowed, true);
    const second = buckets.take("a");
    assert.deepEqual([second.allowed, second.remaining], [true, 0]);
    const denied = buckets.take("a");
    assert.equal(denied.allowed, false);
    assert.equal(denied.retryAfterSeconds, 1);
    now = 500;
    assert.equal(buckets.take("a").allowed, true, "half a window refills one of two tokens");
    assert.equal(buckets.take("a").allowed, false);
    now = 2000;
    const recovered = buckets.take("a");
    assert.deepEqual([recovered.allowed, recovered.remaining], [true, 1]);
  });

  test("keys do not share a bucket", () => {
    const buckets = createTokenBuckets({ max: 1, windowMs: 60_000, maxKeys: 10 });
    assert.equal(buckets.take("a").allowed, true);
    assert.equal(buckets.take("a").allowed, false);
    assert.equal(buckets.take("b").allowed, true);
  });

  test("at the key cap, refilled buckets make room; otherwise new keys share one overflow bucket", () => {
    let now = 0;
    const buckets = createTokenBuckets({ max: 1, windowMs: 1000, maxKeys: 2, now: () => now });
    buckets.take("a");
    buckets.take("b");
    assert.equal(buckets.take("c").allowed, true, "c is the first client in the overflow bucket");
    assert.equal(buckets.take("d").allowed, false, "d shares the drained overflow bucket");
    assert.equal(buckets.take("a").allowed, false, "a was not evicted, so its drained bucket stays");
    now = 2000;
    assert.equal(buckets.take("e").allowed, true, "the sweep dropped the refilled buckets");
    assert.ok(buckets.size <= 3);
  });

  test("sweep drops keys whose bucket has refilled", () => {
    let now = 0;
    const buckets = createTokenBuckets({ max: 2, windowMs: 1000, maxKeys: 10, now: () => now });
    buckets.take("a");
    buckets.take("b");
    buckets.take("b");
    now = 600;
    buckets.sweep();
    assert.equal(buckets.size, 1, "a is full again after half a window, b is not");
    now = 1000;
    buckets.sweep();
    assert.equal(buckets.size, 0);
  });
});

describe("policy by path", () => {
  for (const [method, path, policy] of [
    ["POST", "/konto/verknuepfen", "strict"],
    ["POST", "/KONTO/Verknuepfen/", "strict"],
    ["POST", "/demo/login", "strict"],
    ["POST", "/konto/passwort", "strict"],
    ["GET", "/openapi.json", "docs"],
    ["GET", "/docs", "docs"],
    ["GET", "/me", "api"],
    ["GET", "/konto/verknuepfen", "api"],
    ["GET", "/does-not-exist", "api"],
  ] as const) {
    test(`${method} ${path} uses ${policy}`, () => {
      assert.equal(policyFor(method, path), policy);
    });
  }
});

describe("client ip", () => {
  for (const [ip, key] of [
    ["203.0.113.7", "203.0.113.7"],
    ["::ffff:203.0.113.7", "::ffff:203.0.113.7"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
    ["2001:db8:1:2::9", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["fe80::1%eth0", "fe80:0:0:0::/64"],
  ] as const) {
    test(`${ip} is keyed as ${key}`, () => {
      assert.equal(clientIp(ip), key);
    });
  }
});

describe("rate limited API", () => {
  test("headers on every limited response, then 429 rate_limited with Retry-After", async () => {
    const { call } = startApi({ RATE_LIMIT_API_MAX: "2" });
    const first = await call("GET", "/api/v1/me");
    assert.equal(first.status, 401);
    assert.equal(first.headers.get("ratelimit-limit"), "2");
    assert.equal(first.headers.get("ratelimit-remaining"), "1");
    assert.match(first.headers.get("ratelimit-reset") ?? "", /^\d+$/);
    await call("GET", "/api/v1/me");
    const limited = await call("GET", "/api/v1/me");
    assert.equal(limited.status, 429);
    assert.deepEqual(await limited.json(), { error: "rate_limited" });
    assert.equal(limited.headers.get("ratelimit-remaining"), "0");
    assert.ok(Number(limited.headers.get("retry-after")) >= 1);
  });

  test("/api and /api/v1 share one bucket", async () => {
    const { call } = startApi({ RATE_LIMIT_API_MAX: "2" });
    await call("GET", "/api/v1/me");
    await call("GET", "/api/me");
    assert.equal((await call("GET", "/api/v1/me")).status, 429);
  });

  test("an unknown path under /api/v1 is charged once, not again by the /api alias", async () => {
    const { call } = startApi({ RATE_LIMIT_API_MAX: "2" });
    const first = await call("GET", "/api/v1/does-not-exist");
    assert.equal(first.status, 404);
    assert.equal(first.headers.get("ratelimit-remaining"), "1");
    assert.equal((await call("GET", "/api/v1/does-not-exist")).status, 404);
  });

  test("/health is not limited", async () => {
    const { call } = startApi({ RATE_LIMIT_API_MAX: "1" });
    for (let i = 0; i < 3; i++) {
      const res = await call("GET", "/health");
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("ratelimit-limit"), null);
    }
  });

  test("the docs routes have their own, higher limit", async () => {
    const { call } = startApi({ RATE_LIMIT_API_MAX: "1", RATE_LIMIT_DOCS_MAX: "5" });
    await call("GET", "/api/v1/me");
    const docs = await call("GET", "/api/v1/openapi.json");
    assert.equal(docs.status, 200);
    assert.equal(docs.headers.get("ratelimit-limit"), "5");
  });

  test("signed-in users are keyed by user id: one user's limit does not hit another", async () => {
    const { call, config } = startApi({ RATE_LIMIT_API_MAX: "2" });
    const mueller = await tokenOf("mueller", config);
    const berger = await tokenOf("berger", config);
    assert.equal((await call("GET", "/api/v1/me", { authorization: mueller })).status, 200);
    assert.equal((await call("GET", "/api/v1/me", { authorization: mueller })).status, 200);
    assert.equal((await call("GET", "/api/v1/me", { authorization: mueller })).status, 429);
    assert.equal((await call("GET", "/api/v1/me", { authorization: berger })).status, 200);
    assert.equal((await call("GET", "/api/v1/me")).status, 401, "anonymous requests from the same IP have their own bucket");
  });

  test("a user keeps one bucket across client IPs", async () => {
    const { call, config } = startApi({ RATE_LIMIT_API_MAX: "2", TRUST_PROXY: "1" });
    const mueller = await tokenOf("mueller", config);
    await call("GET", "/api/v1/me", { authorization: mueller, "x-forwarded-for": "203.0.113.1" });
    await call("GET", "/api/v1/me", { authorization: mueller, "x-forwarded-for": "203.0.113.2" });
    const res = await call("GET", "/api/v1/me", { authorization: mueller, "x-forwarded-for": "203.0.113.3" });
    assert.equal(res.status, 429);
  });

  test("an invalid token is keyed by IP, not by the claims it carries", async () => {
    const { call, config } = startApi({ RATE_LIMIT_API_MAX: "2" });
    const forged = (await tokenOf("berger", config)).slice(0, -4) + "AAAA";
    await call("GET", "/api/v1/me", { authorization: forged });
    await call("GET", "/api/v1/me", { authorization: forged });
    assert.equal((await call("GET", "/api/v1/me")).status, 429, "the forged token shared the anonymous IP bucket");
    assert.equal((await call("GET", "/api/v1/me", { authorization: await tokenOf("berger", config) })).status, 200);
  });

  test("a spoofed X-Forwarded-For is ignored when TRUST_PROXY is 0", async () => {
    const { call } = startApi({ RATE_LIMIT_API_MAX: "2", TRUST_PROXY: "0" });
    await call("GET", "/api/v1/me", { "x-forwarded-for": "198.51.100.1" });
    await call("GET", "/api/v1/me", { "x-forwarded-for": "198.51.100.2" });
    const res = await call("GET", "/api/v1/me", { "x-forwarded-for": "198.51.100.3" });
    assert.equal(res.status, 429);
  });

  test("behind one trusted proxy each client IP has its own bucket", async () => {
    const { call } = startApi({ RATE_LIMIT_API_MAX: "1", TRUST_PROXY: "1" });
    assert.equal((await call("GET", "/api/v1/me", { "x-forwarded-for": "198.51.100.1" })).status, 401);
    assert.equal((await call("GET", "/api/v1/me", { "x-forwarded-for": "198.51.100.1" })).status, 429);
    assert.equal((await call("GET", "/api/v1/me", { "x-forwarded-for": "198.51.100.2" })).status, 401);
  });

  test("account linking trips earlier than the general limit", async () => {
    const { call } = startApi({ RATE_LIMIT_API_MAX: "10", RATE_LIMIT_STRICT_MAX: "2" });
    assert.equal((await call("POST", "/api/v1/konto/verknuepfen")).status, 401);
    assert.equal((await call("POST", "/api/konto/verknuepfen/")).status, 401);
    const limited = await call("POST", "/api/v1/KONTO/verknuepfen");
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("ratelimit-limit"), "2");
    assert.equal((await call("GET", "/api/v1/me")).status, 401, "the general bucket is separate");
  });

  test("account linking charges the IP too, so several accounts cannot multiply the strict limit", async () => {
    const { call, config } = startApi({ RATE_LIMIT_STRICT_MAX: "2" });
    const fromUser = async (persona: keyof typeof DEMO_PERSONAS) =>
      (await call("POST", "/api/v1/konto/verknuepfen", { authorization: await tokenOf(persona, config) })).status;
    assert.notEqual(await fromUser("mueller"), 429);
    assert.notEqual(await fromUser("berger"), 429);
    assert.equal(await fromUser("admin"), 429, "the IP bucket is empty although admin's user bucket is full");
  });

  test("the demo login shares the strict limit policy", async () => {
    const { call } = startApi({ RATE_LIMIT_STRICT_MAX: "1" });
    assert.equal((await call("POST", "/api/v1/demo/login")).status, 400);
    assert.equal((await call("POST", "/api/v1/demo/login")).status, 429);
  });

  test("the key cap does not let a client reset its drained bucket by spraying new IPs", async () => {
    const { call } = startApi({ RATE_LIMIT_API_MAX: "1", RATE_LIMIT_MAX_KEYS: "2", TRUST_PROXY: "1" });
    const from = (ip: string) => call("GET", "/api/v1/me", { "x-forwarded-for": ip });
    assert.equal((await from("198.51.100.1")).status, 401);
    assert.equal((await from("198.51.100.1")).status, 429);
    await from("198.51.100.2");
    await from("198.51.100.3");
    await from("198.51.100.4");
    assert.equal((await from("198.51.100.1")).status, 429, "the drained bucket was kept");
  });
});

describe("rate limit config", () => {
  test("defaults", () => {
    const config = loadConfig({ NODE_ENV: "test", DATABASE_URL: "postgres://x", SUPABASE_JWT_SECRET: SECRET });
    assert.deepEqual(
      [config.RATE_LIMIT_WINDOW_SECONDS, config.RATE_LIMIT_API_MAX, config.RATE_LIMIT_DOCS_MAX, config.RATE_LIMIT_STRICT_WINDOW_SECONDS, config.RATE_LIMIT_STRICT_MAX, config.RATE_LIMIT_MAX_KEYS],
      [60, 300, 600, 900, 30, 10_000],
    );
  });

  test("rejects a limit of 0", () => {
    assert.throws(() => loadConfig({ NODE_ENV: "test", DATABASE_URL: "postgres://x", SUPABASE_JWT_SECRET: SECRET, RATE_LIMIT_API_MAX: "0" }));
  });
});
