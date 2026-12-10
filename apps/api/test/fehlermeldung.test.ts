import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, afterEach, describe, test } from "node:test";
import { createApp } from "../src/app";
import { createTokenVerifier, signLocalToken } from "../src/auth/token";
import { loadConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";

const SECRET = "test-secret-test-secret-test-secret-1234";
const { db, pool } = createDb(process.env.DATABASE_URL ?? "");
const config = loadConfig({
  NODE_ENV: "test",
  DATABASE_URL: process.env.DATABASE_URL,
  SUPABASE_JWT_SECRET: SECRET,
  RESEND_API_KEY: "re_test_key",
  BUG_REPORT_TO: "fehler@example.test",
  BUG_REPORT_FROM: "Portal <portal@example.test>",
});
const server: Server = createApp(config, db, createTokenVerifier(config)).listen(0);
const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

/** The API's own calls to Resend are caught here; the test's calls to the API go through. */
const realFetch = globalThis.fetch;
let mails: { headers: Headers; body: Record<string, unknown> }[] = [];
let resendStatus = 200;
globalThis.fetch = async (input, init) => {
  if (String(input).startsWith("https://api.resend.com/")) {
    mails.push({ headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    return new Response("{}", { status: resendStatus });
  }
  return realFetch(input, init);
};

after(async () => {
  globalThis.fetch = realFetch;
  server.close();
  await pool.end();
});
afterEach(() => {
  mails = [];
  resendStatus = 200;
});

const { userId, email } = DEMO_PERSONAS.mueller;
const kunde = async () => `Bearer ${await signLocalToken(config, { userId, email, aal2: false })}`;

/** A PNG signature padded to 300 kB: the body is far above the global 100 kB limit. */
const png = Buffer.alloc(300_000);
png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const screenshot = `data:image/png;base64,${png.toString("base64")}`;

const meldung = (extra: object = {}) => ({
  kategorie: "daten_falsch",
  dringlichkeit: "hoch",
  beschreibung: "Der Abschlag von Whg 3 stimmt nicht",
  screenshot,
  kontext: { url: "/meine-daten/vertraege", projektId: null, userAgent: "test", viewport: "1280x800", zeitpunkt: "2026-12-10T12:00:00Z", appVersion: "test" },
  ...extra,
});

const post = async (body: unknown, authorization?: string) =>
  realFetch(`${origin}/api/v1/fehlermeldungen`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(authorization && { authorization }) },
    body: JSON.stringify(body),
  });

describe("POST /fehlermeldungen", () => {
  test("mails the report as plain text with the screenshot attached, from the session's user", async () => {
    const res = await post(meldung(), await kunde());
    assert.equal(res.status, 204);
    assert.equal(mails.length, 1);
    const [{ headers, body }] = mails;
    assert.equal(headers.get("authorization"), "Bearer re_test_key");
    assert.deepEqual(body.to, ["fehler@example.test"]);
    assert.equal(body.reply_to, email);
    assert.equal(body.html, undefined);
    assert.match(String(body.text), /Der Abschlag von Whg 3 stimmt nicht/);
    assert.match(String(body.text), /Gemeldet von: klaus\.mueller@example\.test \(kunde/);
    assert.deepEqual(body.attachments, [{ filename: "bildschirmfoto.png", content: screenshot.split(",")[1] }]);
  });

  test("refuses an anonymous caller before parsing the large body", async () => {
    const res = await post(meldung());
    assert.equal(res.status, 401);
    assert.equal(mails.length, 0);
  });

  test("refuses a screenshot that is not an image data URL", async () => {
    const res = await post(meldung({ screenshot: "data:text/html;base64,PHNjcmlwdD4=" }), await kunde());
    assert.equal(res.status, 400);
    assert.equal(mails.length, 0);
  });

  test("refuses a file that only claims to be a PNG", async () => {
    const res = await post(meldung({ screenshot: `data:image/png;base64,${Buffer.from("%PDF-1.7 nicht ein Bild").toString("base64")}` }), await kunde());
    assert.equal(res.status, 400);
    assert.equal(mails.length, 0);
  });

  test("answers 502 when Resend refuses the mail", async () => {
    resendStatus = 500;
    const res = await post(meldung({ screenshot: null }), await kunde());
    assert.equal(res.status, 502);
  });
});
