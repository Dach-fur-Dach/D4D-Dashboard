import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { Writable } from "node:stream";
import { after, describe, test } from "node:test";
import { createApp } from "../src/app";
import { createTokenVerifier, signLocalToken } from "../src/auth/token";
import { loadConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";
import { createLogger } from "../src/http/logger";

type LogLine = Record<string, unknown>;

function captureStream(lines: LogLine[]) {
  return new Writable({
    write(chunk, _encoding, done) {
      for (const line of String(chunk).split("\n").filter(Boolean)) lines.push(JSON.parse(line));
      done();
    },
  });
}

const config = loadConfig({
  NODE_ENV: "test",
  DATABASE_URL: process.env.DATABASE_URL,
  SUPABASE_JWT_SECRET: "test-secret-test-secret-test-secret-1234",
});
const lines: LogLine[] = [];
const { db, pool } = createDb(config.DATABASE_URL);
const app = createApp(config, db, createTokenVerifier(config), createLogger("info", captureStream(lines)));
const server = app.listen(0);
const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

after(async () => {
  server.close();
  await pool.end();
});

/** The request line is written on the response's finish event, which can land just after the client has the body. */
async function linesFor(reqId: string, minCount = 1): Promise<LogLine[]> {
  for (let i = 0; i < 50; i++) {
    const found = lines.filter((l) => l.reqId === reqId);
    if (found.length >= minCount) return found;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`no log line for ${reqId}`);
}

describe("request ids", () => {
  test("a safe incoming X-Request-Id is echoed and logged", async () => {
    const res = await fetch(`${origin}/health`, { headers: { "x-request-id": "edge-1234abcd" } });
    assert.equal(res.headers.get("x-request-id"), "edge-1234abcd");
    const [line] = await linesFor("edge-1234abcd");
    assert.equal(line.route, "/health");
  });

  test("without an incoming id a UUID is generated", async () => {
    const res = await fetch(`${origin}/health`);
    const id = res.headers.get("x-request-id") ?? "";
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    await linesFor(id);
  });

  for (const unsafe of ["short", "a".repeat(65), "abc<script>def", "has spaces in it"]) {
    test(`an unsafe incoming id is replaced: ${unsafe.slice(0, 20)}`, async () => {
      const res = await fetch(`${origin}/health`, { headers: { "x-request-id": unsafe } });
      const id = res.headers.get("x-request-id") ?? "";
      assert.notEqual(id, unsafe);
      assert.match(id, /^[0-9a-f-]{36}$/);
      assert.equal(lines.some((l) => l.reqId === unsafe), false);
    });
  }
});

describe("request log lines", () => {
  test("hold method, route pattern, status, duration and role, but no email or token", async () => {
    const { userId, email } = DEMO_PERSONAS.mueller;
    const token = await signLocalToken(config, { userId, email, aal2: false });
    const [projekt] = await (await fetch(`${origin}/api/projekte`, { headers: { authorization: `Bearer ${token}` } })).json();

    const res = await fetch(`${origin}/api/projekte/${projekt.id}`, {
      headers: { authorization: `Bearer ${token}`, "x-request-id": "pii-check-0001" },
    });
    assert.equal(res.status, 200);
    const [line] = await linesFor("pii-check-0001");

    assert.equal(line.method, "GET");
    assert.equal(line.route, "/api/projekte/:projektId");
    assert.equal(line.status, 200);
    assert.equal(line.role, "kunde");
    assert.equal(typeof line.durationMs, "number");
    const raw = JSON.stringify(lines);
    assert.equal(raw.includes(email), false, "email in logs");
    assert.equal(raw.includes(token), false, "token in logs");
    assert.equal(raw.includes(projekt.id), false, "raw URL with ids in logs");
    assert.equal(raw.toLowerCase().includes("bearer"), false, "authorization header in logs");
  });

  test("an authorization denial is logged as a warning with the request id", async () => {
    const { userId, email } = DEMO_PERSONAS.berger;
    const token = await signLocalToken(config, { userId, email, aal2: false });
    const res = await fetch(`${origin}/api/admin/projekte`, {
      headers: { authorization: `Bearer ${token}`, "x-request-id": "denied-check-01" },
    });
    assert.equal(res.status, 403);
    const found = await linesFor("denied-check-01", 2);
    const warning = found.find((l) => l.level === "warn");
    assert.equal(warning?.msg, "authz denied");
    assert.equal(warning?.role, "kunde");
    assert.equal(JSON.stringify(found).includes(email), false);
  });

  test("an unmatched path logs no raw URL", async () => {
    await fetch(`${origin}/api/does-not-exist/secret-token-in-path`, { headers: { "x-request-id": "unmatched-0001" } });
    const [line] = await linesFor("unmatched-0001");
    assert.equal(line.route, "(unmatched)");
    assert.equal(line.status, 404);
    assert.equal(JSON.stringify(line).includes("secret-token-in-path"), false);
  });
});

describe("redaction", () => {
  test("headers and common personal fields are censored even if a caller logs them", () => {
    const captured: LogLine[] = [];
    const logger = createLogger("info", captureStream(captured));
    logger.info({
      headers: { authorization: "Bearer abc.def.ghi", cookie: "sb=1" },
      email: "jemand@example.test",
      user: { email: "jemand@example.test", name: "Erika Muster", telefon: "+49 30 1234567" },
      token: "abc.def.ghi",
    });
    logger.error({ err: new Error("Failed query, params: param-secret@example.test") }, "boom");
    const raw = JSON.stringify(captured);
    for (const secret of ["abc.def.ghi", "sb=1", "jemand@example.test", "Erika Muster", "1234567", "param-secret"]) {
      assert.equal(raw.includes(secret), false, secret);
    }
  });

  test("the config defaults to silent in tests and info elsewhere", () => {
    assert.equal(config.LOG_LEVEL, "silent");
    const prod = loadConfig({
      NODE_ENV: "production",
      DATABASE_URL: "postgres://x",
      SUPABASE_JWKS_URL: "https://x.supabase.co/auth/v1/.well-known/jwks.json",
      SUPABASE_JWT_ISSUER: "https://x.supabase.co/auth/v1",
    });
    assert.equal(prod.LOG_LEVEL, "info");
    assert.throws(() => loadConfig({ ...process.env, NODE_ENV: "test", DATABASE_URL: "postgres://x", SUPABASE_JWT_SECRET: config.SUPABASE_JWT_SECRET, LOG_LEVEL: "loud" }));
  });
});
