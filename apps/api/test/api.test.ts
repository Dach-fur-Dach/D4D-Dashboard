import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import { SignJWT } from "jose";
import { createApp } from "../src/app";
import { createTokenVerifier, signLocalToken } from "../src/auth/token";
import { loadConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";

const config = loadConfig({
  NODE_ENV: "test",
  DATABASE_URL: process.env.DATABASE_URL,
  SUPABASE_JWT_SECRET: "test-secret-test-secret-test-secret-1234",
  DEMO_LOGINS: "true",
});
const { db, pool } = createDb(config.DATABASE_URL);
const app = createApp(config, db, createTokenVerifier(config));
const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;

type Json = Record<string, unknown> & { id: string };
const token = (userId: string, email: string, aal2 = false) => signLocalToken(config, { userId, email, aal2 });

async function call(method: string, path: string, auth?: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

let admin: string;
let mueller: string;
let berger: string;
let muellerProjekt: Json;
let bergerProjekt: Json;

before(async () => {
  admin = await token(DEMO_PERSONAS.admin.userId, DEMO_PERSONAS.admin.email, true);
  mueller = await token(DEMO_PERSONAS.mueller.userId, DEMO_PERSONAS.mueller.email);
  berger = await token(DEMO_PERSONAS.berger.userId, DEMO_PERSONAS.berger.email);
  [muellerProjekt] = (await call("GET", "/projekte", mueller)).body;
  [bergerProjekt] = (await call("GET", "/projekte", berger)).body;
});

after(async () => {
  server.close();
  await pool.end();
});

describe("authentication", () => {
  test("no token is 401", async () => {
    assert.equal((await call("GET", "/me")).status, 401);
  });

  test("a token signed with another secret is 401", async () => {
    const forged = await signLocalToken({ ...config, SUPABASE_JWT_SECRET: "another-secret-another-secret-12345678" }, {
      userId: DEMO_PERSONAS.admin.userId, email: DEMO_PERSONAS.admin.email, aal2: true,
    });
    assert.equal((await call("GET", "/admin/projekte", forged)).status, 401);
  });

  test("a token without exp is 401", async () => {
    const noExp = await new SignJWT({ email: DEMO_PERSONAS.mueller.email })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(DEMO_PERSONAS.mueller.userId)
      .setAudience("authenticated")
      .sign(new TextEncoder().encode(config.SUPABASE_JWT_SECRET));
    assert.equal((await call("GET", "/me", noExp)).status, 401);
  });

  test("the config refuses demo logins in production and an unset NODE_ENV", () => {
    const env = { DATABASE_URL: "postgres://x", SUPABASE_JWT_SECRET: config.SUPABASE_JWT_SECRET, DEMO_LOGINS: "true" };
    assert.throws(() => loadConfig({ ...env, NODE_ENV: "production", SUPABASE_JWT_ISSUER: "https://x.supabase.co/auth/v1" }));
    assert.throws(() => loadConfig(env));
  });

  test("a valid login without a profile is 403", async () => {
    assert.equal((await call("GET", "/me", await token(randomUUID(), "fremd@example.test"))).status, 403);
  });

  test("/me returns role and own Kunde", async () => {
    const res = await call("GET", "/me", mueller);
    assert.equal(res.status, 200);
    assert.equal(res.body.role, "kunde");
    assert.equal(res.body.kunde.nachname, "Müller");
    assert.equal("userId" in res.body.kunde, false);
  });
});

describe("admin access", () => {
  test("a kunde cannot reach admin routes", async () => {
    assert.equal((await call("GET", "/admin/projekte", mueller)).status, 403);
  });

  test("an admin without MFA is refused", async () => {
    const noMfa = await token(DEMO_PERSONAS.admin.userId, DEMO_PERSONAS.admin.email, false);
    const res = await call("GET", "/admin/projekte", noMfa);
    assert.deepEqual([res.status, res.body.error], [403, "mfa_required"]);
  });

  test("an admin with MFA sees every Projekt with account status", async () => {
    const res = await call("GET", "/admin/projekte", admin);
    assert.equal(res.status, 200);
    assert.equal(res.body.length, 4);
    assert.ok(res.body.some((p: { konto: string }) => p.konto === "eingeladen"));
  });

  test("internal data is only on the admin route", async () => {
    const asKunde = await call("GET", `/projekte/${muellerProjekt.id}`, mueller);
    assert.equal("interneNotiz" in asKunde.body, false);
    const intern = await call("GET", `/admin/projekte/${muellerProjekt.id}/intern`, admin);
    assert.match(intern.body.interneNotiz, /Mieterwechsel/);
  });
});

describe("ownership", () => {
  test("a landlord lists only their own buildings", async () => {
    assert.equal((await call("GET", "/projekte", mueller)).body.length, 1);
    assert.equal((await call("GET", "/projekte", berger)).body.length, 2);
  });

  test("another landlord's Projekt is 404, not 403", async () => {
    assert.equal((await call("GET", `/projekte/${bergerProjekt.id}`, mueller)).status, 404);
    assert.equal((await call("GET", `/projekte/${bergerProjekt.id}/stromvertraege`, mueller)).status, 404);
  });

  test("a child id from another Projekt is 404", async () => {
    const [bergerWohnung] = (await call("GET", `/projekte/${bergerProjekt.id}/wohnungen`, berger)).body;
    const res = await call("PATCH", `/projekte/${muellerProjekt.id}/wohnungen/${bergerWohnung.id}`, mueller, { bezeichnung: "gekapert" });
    assert.equal(res.status, 404);
  });

  test("a Zähler cannot point at a Wohnung of another Projekt", async () => {
    const [bergerWohnung] = (await call("GET", `/projekte/${bergerProjekt.id}/wohnungen`, berger)).body;
    const res = await call("POST", `/projekte/${muellerProjekt.id}/zaehler`, mueller, { art: "unterzaehler", wohnungId: bergerWohnung.id });
    assert.equal(res.status, 409);
  });
});

describe("validation and changes", () => {
  test("a landlord cannot set admin-only fields", async () => {
    const res = await call("PATCH", `/projekte/${muellerProjekt.id}`, mueller, { vertragsstatus: "jahresabrechnung" });
    assert.equal(res.status, 400);
  });

  test("ct/kWh typed into a EUR/kWh field is rejected", async () => {
    const res = await call("PATCH", `/projekte/${muellerProjekt.id}`, mueller, { pvArbeitspreisDefault: 27 });
    assert.deepEqual([res.status, res.body.error], [400, "validation"]);
  });

  test("a landlord cannot change their email, which would probe other landlords", async () => {
    assert.equal((await call("PATCH", "/kunde", mueller, { email: DEMO_PERSONAS.berger.email })).status, 400);
  });

  test("an empty PATCH is rejected", async () => {
    assert.equal((await call("PATCH", "/kunde", mueller, {})).status, 400);
  });

  test("a change is written to the audit log with field names only", async () => {
    const res = await call("PATCH", `/projekte/${muellerProjekt.id}`, mueller, { abschlagDefault: 61 });
    assert.equal(res.status, 200);
    assert.equal(res.body.abschlagDefault, 61);
    const audit = await call("GET", `/admin/projekte/${muellerProjekt.id}/audit`, admin);
    assert.deepEqual(audit.body[0].changes, ["abschlagDefault"]);
    assert.equal(audit.body[0].actorRole, "kunde");
  });

  test("a new Stromvertrag copies the Projekt prices", async () => {
    const wohnung = (await call("POST", `/projekte/${muellerProjekt.id}/wohnungen`, mueller, { bezeichnung: "WE 4, Anbau" })).body;
    const vertrag = await call("POST", `/projekte/${muellerProjekt.id}/stromvertraege`, mueller, {
      wohnungId: wohnung.id, vorname: "Ida", nachname: "Neumann", startdatum: "2026-12-01",
    });
    assert.equal(vertrag.status, 201);
    assert.deepEqual([vertrag.body.pvArbeitspreis, vertrag.body.monatlicherAbschlag], [0.27, 61]);
  });

  test("a Wohnung with tenant history cannot be deleted", async () => {
    const [wohnung] = (await call("GET", `/projekte/${muellerProjekt.id}/wohnungen`, mueller)).body;
    assert.equal((await call("DELETE", `/projekte/${muellerProjekt.id}/wohnungen/${wohnung.id}`, mueller)).status, 409);
  });

  test("only ended contracts can be anonymised, and only by an admin", async () => {
    const vertraege = (await call("GET", `/projekte/${muellerProjekt.id}/stromvertraege`, admin)).body as Json[];
    const running = vertraege.find((v) => v.enddatum === null)!;
    const path = `/projekte/${muellerProjekt.id}/stromvertraege/${running.id}/anonymisieren`;
    assert.equal((await call("POST", path, mueller)).status, 403);
    assert.deepEqual((await call("POST", path, admin)).body, { error: "vertrag_laeuft_noch" });
  });

  test("Abrechnungen are empty until the billing data arrives", async () => {
    assert.deepEqual((await call("GET", `/projekte/${muellerProjekt.id}/abrechnungen`, mueller)).body, []);
  });
});

describe("invitation flow", () => {
  const email = `neu-${randomUUID().slice(0, 8)}@example.test`;
  const userId = randomUUID();
  let inviteToken: string;
  let kundeId: string;

  test("an admin creates a Kunde, a Projekt and an invitation", async () => {
    kundeId = (await call("POST", "/admin/kunden", admin, { vorname: "Eva", nachname: "Neu", email })).body.id;
    const projekt = await call("POST", `/admin/kunden/${kundeId}/projekte`, admin, { projektname: "Neubau" });
    const invite = await call("POST", `/admin/kunden/${kundeId}/einladungen`, admin, { projektId: projekt.body.id });
    assert.equal(invite.status, 201);
    assert.equal("tokenHash" in invite.body, false);
    inviteToken = invite.body.token;
  });

  test("the public preview shows name and building only", async () => {
    const res = await call("GET", `/einladungen/${inviteToken}`);
    assert.deepEqual(res.body, { email, vorname: "Eva", nachname: "Neu", projektname: "Neubau" });
    assert.equal((await call("GET", `/einladungen/${"x".repeat(43)}`)).status, 404);
  });

  test("a sign-up with another email cannot accept it", async () => {
    const other = randomUUID();
    await pool.query("insert into auth.users (id, email) values ($1, $2)", [other, "jemand@example.test"]);
    assert.equal((await call("POST", `/einladungen/${inviteToken}/annehmen`, await token(other, "jemand@example.test"))).status, 403);
  });

  test("the invited user accepts once and then sees their Projekt", async () => {
    await pool.query("insert into auth.users (id, email) values ($1, $2)", [userId, email]);
    const session = await token(userId, email);
    assert.equal((await call("POST", `/einladungen/${inviteToken}/annehmen`, session)).status, 201);
    assert.equal((await call("POST", `/einladungen/${inviteToken}/annehmen`, session)).status, 409);
    assert.equal((await call("GET", `/einladungen/${inviteToken}`)).status, 404);
    const projekte = await call("GET", "/projekte", session);
    assert.deepEqual(projekte.body.map((p: { projektname: string }) => p.projektname), ["Neubau"]);
  });

  test("a Kunde with a login cannot be invited again", async () => {
    assert.equal((await call("POST", `/admin/kunden/${kundeId}/einladungen`, admin, {})).status, 409);
  });
});

describe("demo logins", () => {
  test("a demo token works like a Supabase token", async () => {
    const login = await call("POST", "/demo/login", undefined, { persona: "berger" });
    const me = await call("GET", "/me", login.body.accessToken);
    assert.equal(me.body.kunde.firma, "Berger Hausverwaltung GmbH");
  });
});
