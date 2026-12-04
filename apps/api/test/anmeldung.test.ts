import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, afterEach, describe, test } from "node:test";
import { sql } from "drizzle-orm";
import { createApp } from "../src/app";
import { createTokenVerifier } from "../src/auth/token";
import { loadConfig, type Config } from "../src/config";
import { createDb } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";

/** Never a real project: the stubbed fetch below answers every request to this host. */
const SUPABASE_URL = "https://stub-project.supabase.test";
const SERVICE_ROLE_KEY = "stub-service-role-key";
/** Seeded Kunde without a login (src/db/seed.ts). */
const UNLINKED = "jonas.schmidt@example.test";
const UNKNOWN = "niemand@example.test";

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: process.env.DATABASE_URL,
  SUPABASE_JWT_SECRET: "test-secret-test-secret-test-secret-1234",
  // High enough that the strict IP policy stays out of these tests; the per-email limit is tested on its own.
  RATE_LIMIT_STRICT_MAX: "1000",
};
const configured = loadConfig({ ...baseEnv, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY });
const unconfigured = loadConfig(baseEnv);
const { db, pool } = createDb(configured.DATABASE_URL);

type Sent = { url: URL; init: RequestInit };
let sent: Sent[] = [];
const defaultAnswer = (url: URL): Response =>
  url.pathname === "/auth/v1/admin/users" ? Response.json({ error_code: "email_exists" }, { status: 422 }) : Response.json({});
let supabaseAnswer = defaultAnswer;
const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  if (url.origin !== SUPABASE_URL) return realFetch(input, init);
  sent.push({ url, init: init ?? {} });
  return supabaseAnswer(url);
};

function serve(config: Config): { server: Server; base: string } {
  const server = createApp(config, db, createTokenVerifier(config)).listen(0);
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1` };
}

const withSupabase = serve(configured);
const withoutSupabase = serve(unconfigured);

async function postEmail(base: string, path: string, body: unknown) {
  const res = await realFetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as { status?: string; error?: string } };
}

const status = async (email: string) => (await postEmail(withSupabase.base, "/anmeldung/status", { email })).body.status;
const requestCode = (email: string, base = withSupabase.base) => postEmail(base, "/anmeldung/code", { email });

/** The stand-in auth.users has no passwords; the tests set a hash marker where they need one. */
const setPassword = (userId: string, value: string | null) =>
  db.execute(sql`update auth.users set encrypted_password = ${value} where id = ${userId}`);

afterEach(async () => {
  sent = [];
  supabaseAnswer = defaultAnswer;
  await setPassword(DEMO_PERSONAS.mueller.userId, null);
  await setPassword(DEMO_PERSONAS.admin.userId, null);
});

after(async () => {
  globalThis.fetch = realFetch;
  withSupabase.server.close();
  withoutSupabase.server.close();
  await pool.end();
});

describe("POST /anmeldung/status", () => {
  test("a login with a password gets the password field, for landlords and admins", async () => {
    await setPassword(DEMO_PERSONAS.mueller.userId, "$2a$10$hash");
    await setPassword(DEMO_PERSONAS.admin.userId, "$2a$10$hash");
    assert.equal(await status(DEMO_PERSONAS.mueller.email), "passwort");
    assert.equal(await status(DEMO_PERSONAS.admin.email.toUpperCase()), "passwort");
  });

  test("a Kunde without a password gets the first-login code, linked or not", async () => {
    assert.equal(await status(UNLINKED), "erstanmeldung");
    assert.equal(await status(DEMO_PERSONAS.mueller.email), "erstanmeldung");
  });

  test("an unknown email and an admin without a password have no access", async () => {
    assert.equal(await status(UNKNOWN), "unbekannt");
    assert.equal(await status(DEMO_PERSONAS.admin.email), "unbekannt");
  });

  test("refuses a malformed body", async () => {
    assert.equal((await postEmail(withSupabase.base, "/anmeldung/status", { email: "kein-email" })).status, 400);
    assert.equal((await postEmail(withSupabase.base, "/anmeldung/status", { email: UNLINKED, extra: 1 })).status, 400);
  });
});

describe("POST /anmeldung/code", () => {
  test("answers 503 without the Supabase settings", async () => {
    assert.deepEqual(await requestCode(UNLINKED, withoutSupabase.base), { status: 503, body: { error: "anmeldung_nicht_konfiguriert" } });
    assert.equal(sent.length, 0);
  });

  test("an unknown email gets 404 and no email", async () => {
    assert.equal((await requestCode(UNKNOWN)).status, 404);
    assert.equal(sent.length, 0);
  });

  test("first login: creates the login if needed, then sends the code without creating another user", async () => {
    assert.equal((await requestCode(UNLINKED)).status, 204);
    const [create, otp] = sent;
    assert.equal(create.url.pathname, "/auth/v1/admin/users");
    assert.deepEqual(JSON.parse(String(create.init.body)), { email: UNLINKED, email_confirm: true });
    assert.equal(new Headers(create.init.headers).get("authorization"), `Bearer ${SERVICE_ROLE_KEY}`);
    assert.equal(otp.url.pathname, "/auth/v1/otp");
    assert.deepEqual(JSON.parse(String(otp.init.body)), { email: UNLINKED, create_user: false });
  });

  test("forgotten password: sends the code to the existing login only", async () => {
    await setPassword(DEMO_PERSONAS.mueller.userId, "$2a$10$hash");
    assert.equal((await requestCode(DEMO_PERSONAS.mueller.email)).status, 204);
    assert.deepEqual(sent.map((s) => s.url.pathname), ["/auth/v1/otp"]);
  });

  test("Supabase's mail limit and failures get their own answers", async () => {
    supabaseAnswer = (url) => (url.pathname === "/auth/v1/otp" ? Response.json({}, { status: 429 }) : defaultAnswer(url));
    assert.deepEqual(await requestCode(UNLINKED), { status: 429, body: { error: "mail_limit" } });
    supabaseAnswer = () => Response.json({ msg: "boom" }, { status: 500 });
    assert.deepEqual(await requestCode(UNLINKED), { status: 502, body: { error: "code_fehlgeschlagen" } });
  });

  test("an admin never gets a code, even with a password", async () => {
    await setPassword(DEMO_PERSONAS.admin.userId, "$2a$10$hash");
    assert.equal((await requestCode(DEMO_PERSONAS.admin.email)).status, 404);
    assert.equal(sent.length, 0);
  });

  test("sends at most 5 codes per email and hour, and unknown emails do not use the budget", async () => {
    const email = DEMO_PERSONAS.berger.email;
    for (let i = 0; i < 6; i++) await requestCode(UNKNOWN);
    const answers = [];
    for (let i = 0; i < 6; i++) answers.push((await requestCode(email)).status);
    assert.deepEqual(answers, [204, 204, 204, 204, 204, 429]);
  });
});
