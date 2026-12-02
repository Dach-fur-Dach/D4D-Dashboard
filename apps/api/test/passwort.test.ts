import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, afterEach, before, describe, test } from "node:test";
import { and, desc, eq } from "drizzle-orm";
import { createApp } from "../src/app";
import { createTokenVerifier, signLocalToken } from "../src/auth/token";
import { loadConfig, type Config } from "../src/config";
import { createDb } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";
import { auditLog } from "../src/db/schema";

/** Never a real project: the stubbed fetch below answers every request to this host. */
const SUPABASE_URL = "https://stub-project.supabase.test";
const SERVICE_ROLE_KEY = "stub-service-role-key";
const CURRENT = "altes-passwort-1";
const NEW = "neues-passwort-2";

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: process.env.DATABASE_URL,
  SUPABASE_JWT_SECRET: "test-secret-test-secret-test-secret-1234",
};
const configured = loadConfig({ ...baseEnv, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY });
const unconfigured = loadConfig(baseEnv);
const { db, pool } = createDb(configured.DATABASE_URL);

type Sent = { url: URL; init: RequestInit };
let sent: Sent[] = [];

/** The stub's Supabase: the token endpoint accepts CURRENT only, the admin update and logout succeed. */
const defaultAnswer = (url: URL, init: RequestInit): Response => {
  if (url.pathname === "/auth/v1/token") {
    const { password } = JSON.parse(String(init.body)) as { password: string };
    return password === CURRENT
      ? Response.json({ access_token: "check-session-token" })
      : Response.json({ error_code: "invalid_credentials" }, { status: 400 });
  }
  if (url.pathname === "/auth/v1/logout") return new Response(null, { status: 204 });
  return Response.json({ id: "stub-user" });
};
let supabaseAnswer = defaultAnswer;
const realFetch = globalThis.fetch;

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  if (url.origin !== SUPABASE_URL) return realFetch(input, init);
  sent.push({ url, init: init ?? {} });
  return supabaseAnswer(url, init ?? {});
};

function serve(config: Config): { server: Server; base: string } {
  const server = createApp(config, db, createTokenVerifier(config)).listen(0);
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1` };
}

const withSupabase = serve(configured);
const withoutSupabase = serve(unconfigured);

const token = (userId: string, email: string, aal2: boolean) => signLocalToken(configured, { userId, email, aal2 });

async function changePassword(base: string, auth: string, body: unknown = { aktuellesPasswort: CURRENT, neuesPasswort: NEW }) {
  const res = await realFetch(`${base}/konto/passwort`, {
    method: "POST",
    headers: { authorization: `Bearer ${auth}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as { error?: string; issues?: { path: string }[] } };
}

const updates = () => sent.filter((s) => s.url.pathname.startsWith("/auth/v1/admin/users/"));

let mueller: string;
let admin: string;
let adminNoMfa: string;

before(async () => {
  mueller = await token(DEMO_PERSONAS.mueller.userId, DEMO_PERSONAS.mueller.email, false);
  admin = await token(DEMO_PERSONAS.admin.userId, DEMO_PERSONAS.admin.email, true);
  adminNoMfa = await token(DEMO_PERSONAS.admin.userId, DEMO_PERSONAS.admin.email, false);
});

afterEach(() => {
  sent = [];
  supabaseAnswer = defaultAnswer;
});

after(async () => {
  globalThis.fetch = realFetch;
  withSupabase.server.close();
  withoutSupabase.server.close();
  await pool.end();
});

describe("POST /konto/passwort", () => {
  test("needs a session, and an admin needs MFA, before Supabase is called", async () => {
    assert.equal((await changePassword(withSupabase.base, "not-a-token")).status, 401);
    assert.equal((await changePassword(withSupabase.base, adminNoMfa)).body.error, "mfa_required");
    assert.equal(sent.length, 0);
  });

  test("answers 503 passwort_nicht_konfiguriert without the Supabase settings", async () => {
    assert.deepEqual(await changePassword(withoutSupabase.base, mueller), { status: 503, body: { error: "passwort_nicht_konfiguriert" } });
    assert.equal(sent.length, 0);
  });

  test("a wrong current password changes nothing and points at the field", async () => {
    const res = await changePassword(withSupabase.base, mueller, { aktuellesPasswort: "falsch-falsch", neuesPasswort: NEW });
    assert.equal(res.status, 400);
    assert.equal(res.body.issues?.[0]?.path, "aktuellesPasswort");
    assert.equal(updates().length, 0);
  });

  test("checks the current password with the token's email, then sets the new one for the token's user", async () => {
    assert.equal((await changePassword(withSupabase.base, mueller)).status, 204);
    const check = sent.find((s) => s.url.pathname === "/auth/v1/token");
    assert.ok(check);
    assert.equal(check.url.searchParams.get("grant_type"), "password");
    assert.deepEqual(JSON.parse(String(check.init.body)), { email: DEMO_PERSONAS.mueller.email, password: CURRENT });
    const [update] = updates();
    assert.equal(update.url.pathname, `/auth/v1/admin/users/${DEMO_PERSONAS.mueller.userId}`);
    assert.equal(update.init.method, "PUT");
    assert.equal(new Headers(update.init.headers).get("authorization"), `Bearer ${SERVICE_ROLE_KEY}`);
    assert.deepEqual(JSON.parse(String(update.init.body)), { password: NEW });
  });

  test("ends the session the check opened", async () => {
    await changePassword(withSupabase.base, mueller);
    const logout = sent.find((s) => s.url.pathname === "/auth/v1/logout");
    assert.ok(logout);
    assert.equal(new Headers(logout.init.headers).get("authorization"), "Bearer check-session-token");
  });

  test("works for an admin with MFA", async () => {
    assert.equal((await changePassword(withSupabase.base, admin)).status, 204);
    assert.equal(updates()[0]?.url.pathname, `/auth/v1/admin/users/${DEMO_PERSONAS.admin.userId}`);
  });

  test("writes an audit row with the field name only", async () => {
    await changePassword(withSupabase.base, mueller);
    const [row] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entitaet, "anmeldung"), eq(auditLog.entitaetId, DEMO_PERSONAS.mueller.userId), eq(auditLog.aktion, "aendern")))
      .orderBy(desc(auditLog.at))
      .limit(1);
    assert.deepEqual([row.changes, row.projektId, row.actorRole], [["passwort"], null, "kunde"]);
    assert.ok(!JSON.stringify(row).includes(NEW));
  });

  test("refuses a short password, an unchanged one and extra fields before Supabase is called", async () => {
    assert.equal((await changePassword(withSupabase.base, mueller, { aktuellesPasswort: CURRENT, neuesPasswort: "kurz" })).status, 400);
    assert.equal((await changePassword(withSupabase.base, mueller, { aktuellesPasswort: CURRENT, neuesPasswort: CURRENT })).status, 400);
    assert.equal((await changePassword(withSupabase.base, mueller, { aktuellesPasswort: CURRENT, neuesPasswort: NEW, userId: "x" })).status, 400);
    assert.equal(sent.length, 0);
  });

  test("Supabase's refusals and failures get their own answers", async () => {
    supabaseAnswer = (url, init) => (url.pathname.startsWith("/auth/v1/admin/") ? Response.json({ error_code: "weak_password" }, { status: 422 }) : defaultAnswer(url, init));
    const weak = await changePassword(withSupabase.base, mueller);
    assert.deepEqual([weak.status, weak.body.issues?.[0]?.path], [400, "neuesPasswort"]);
    supabaseAnswer = () => Response.json({ error_code: "over_request_rate_limit" }, { status: 429 });
    assert.deepEqual(await changePassword(withSupabase.base, mueller), { status: 429, body: { error: "rate_limited" } });
    supabaseAnswer = () => Response.json({ msg: "boom" }, { status: 500 });
    assert.deepEqual(await changePassword(withSupabase.base, mueller), { status: 502, body: { error: "passwort_fehlgeschlagen" } });
  });
});
