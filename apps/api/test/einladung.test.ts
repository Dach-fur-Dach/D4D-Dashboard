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
import { auditLog, kunde } from "../src/db/schema";

/** Never a real project: the stubbed fetch below answers every request to this host. */
const SUPABASE_URL = "https://stub-project.supabase.test";
const SERVICE_ROLE_KEY = "stub-service-role-key";
const WEB_URL = "https://portal.example.test";

const baseEnv = {
  NODE_ENV: "test",
  DATABASE_URL: process.env.DATABASE_URL,
  SUPABASE_JWT_SECRET: "test-secret-test-secret-test-secret-1234",
};
const configured = loadConfig({ ...baseEnv, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_ROLE_KEY, WEB_URL });
const unconfigured = loadConfig(baseEnv);
const { db, pool } = createDb(configured.DATABASE_URL);

type Sent = { url: string; init: RequestInit };
let sent: Sent[] = [];
let supabaseAnswer: () => Response = () => Response.json({ id: "stub-user" });
const realFetch = globalThis.fetch;

/** Requests to the stub Supabase host are recorded and answered here; the test's own calls to the API pass through. */
globalThis.fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : input.toString();
  if (!url.startsWith(SUPABASE_URL)) return realFetch(input, init);
  sent.push({ url, init: init ?? {} });
  return supabaseAnswer();
};

function serve(config: Config): { server: Server; base: string } {
  const server = createApp(config, db, createTokenVerifier(config)).listen(0);
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1` };
}

const withSupabase = serve(configured);
const withoutSupabase = serve(unconfigured);

const token = (userId: string, email: string, aal2: boolean) => signLocalToken(configured, { userId, email, aal2 });

async function invite(base: string, kundeId: string, auth: string) {
  const res = await realFetch(`${base}/admin/kunden/${kundeId}/einladen`, {
    method: "POST",
    headers: { authorization: `Bearer ${auth}`, "content-type": "application/json" },
    body: "{}",
  });
  return { status: res.status, body: (await res.json()) as { error?: string; email?: string } };
}

let admin: string;
let adminNoMfa: string;
let mueller: string;
let unlinked: { id: string; email: string };
let linkedId: string;

before(async () => {
  admin = await token(DEMO_PERSONAS.admin.userId, DEMO_PERSONAS.admin.email, true);
  adminNoMfa = await token(DEMO_PERSONAS.admin.userId, DEMO_PERSONAS.admin.email, false);
  mueller = await token(DEMO_PERSONAS.mueller.userId, DEMO_PERSONAS.mueller.email, false);
  const [row] = await db.select({ id: kunde.id, email: kunde.email }).from(kunde).where(eq(kunde.email, "jonas.schmidt@example.test"));
  unlinked = { id: row.id, email: row.email ?? "" };
  const [linked] = await db.select({ id: kunde.id }).from(kunde).where(eq(kunde.userId, DEMO_PERSONAS.mueller.userId));
  linkedId = linked.id;
});

afterEach(() => {
  sent = [];
  supabaseAnswer = () => Response.json({ id: "stub-user" });
});

after(async () => {
  globalThis.fetch = realFetch;
  withSupabase.server.close();
  withoutSupabase.server.close();
  await pool.end();
});

describe("POST /admin/kunden/:kundeId/einladen", () => {
  test("is admin only, with MFA, and never reaches Supabase otherwise", async () => {
    assert.equal((await invite(withSupabase.base, unlinked.id, mueller)).status, 403);
    assert.deepEqual((await invite(withSupabase.base, unlinked.id, adminNoMfa)).body.error, "mfa_required");
    assert.equal(sent.length, 0);
  });

  test("answers 503 einladung_nicht_konfiguriert without the Supabase settings", async () => {
    assert.deepEqual(await invite(withoutSupabase.base, unlinked.id, admin), { status: 503, body: { error: "einladung_nicht_konfiguriert" } });
    assert.equal(sent.length, 0);
  });

  test("calls the Supabase invite endpoint with the service role key and the Kunde's email", async () => {
    const res = await invite(withSupabase.base, unlinked.id, admin);
    assert.deepEqual(res, { status: 200, body: { email: unlinked.email } });
    assert.equal(sent.length, 1);
    const [{ url, init }] = sent;
    const expectedUrl = new URL("/auth/v1/invite", SUPABASE_URL);
    expectedUrl.searchParams.set("redirect_to", `${WEB_URL}/passwort-setzen`);
    assert.equal(url, expectedUrl.toString());
    assert.equal(init.method, "POST");
    const headers = new Headers(init.headers);
    assert.equal(headers.get("apikey"), SERVICE_ROLE_KEY);
    assert.equal(headers.get("authorization"), `Bearer ${SERVICE_ROLE_KEY}`);
    assert.deepEqual(JSON.parse(String(init.body)), { email: unlinked.email });
  });

  test("writes an audit row without the email", async () => {
    await invite(withSupabase.base, unlinked.id, admin);
    const [row] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.entitaet, "kunde"), eq(auditLog.entitaetId, unlinked.id)))
      .orderBy(desc(auditLog.at))
      .limit(1);
    assert.deepEqual([row.aktion, row.changes, row.projektId], ["aendern", ["einladung"], null]);
  });

  test("a Kunde with a linked login is refused before Supabase is called", async () => {
    assert.deepEqual(await invite(withSupabase.base, linkedId, admin), { status: 409, body: { error: "konto_existiert" } });
    assert.equal(sent.length, 0);
  });

  test("an existing Supabase login is reported as konto_existiert", async () => {
    supabaseAnswer = () => Response.json({ code: 422, error_code: "email_exists", msg: "A user with this email address has already been registered" }, { status: 422 });
    assert.deepEqual(await invite(withSupabase.base, unlinked.id, admin), { status: 409, body: { error: "konto_existiert" } });
  });

  test("Supabase's mail limit and other failures get their own codes", async () => {
    supabaseAnswer = () => Response.json({ error_code: "over_email_send_rate_limit" }, { status: 429 });
    assert.deepEqual((await invite(withSupabase.base, unlinked.id, admin)).body.error, "mail_limit");
    supabaseAnswer = () => Response.json({ msg: "boom" }, { status: 500 });
    assert.deepEqual(await invite(withSupabase.base, unlinked.id, admin), { status: 502, body: { error: "einladung_fehlgeschlagen" } });
  });

  test("a body is refused", async () => {
    const res = await realFetch(`${withSupabase.base}/admin/kunden/${unlinked.id}/einladen`, {
      method: "POST",
      headers: { authorization: `Bearer ${admin}`, "content-type": "application/json" },
      body: JSON.stringify({ email: "other@example.test" }),
    });
    assert.equal(res.status, 400);
    assert.equal(sent.length, 0);
  });
});
