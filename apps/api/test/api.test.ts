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
    assert.ok(res.body.some((p: { konto: string }) => p.konto === "keine_einladung"));
  });

  test("the overview bundle is admin only", async () => {
    assert.equal((await call("GET", "/admin/uebersicht", mueller)).status, 403);
    const noMfa = await token(DEMO_PERSONAS.admin.userId, DEMO_PERSONAS.admin.email, false);
    assert.deepEqual((await call("GET", "/admin/uebersicht", noMfa)).body.error, "mfa_required");
  });

  test("the overview bundle holds every Projekt with its rows and no login ids", async () => {
    const res = await call("GET", "/admin/uebersicht", admin);
    assert.equal(res.status, 200);
    const perProjekt = (await call("GET", "/admin/projekte", admin)).body as { id: string; wohnungCount: number; zaehlerCount: number }[];
    assert.equal(res.body.projekte.length, perProjekt.length);
    for (const p of perProjekt) {
      assert.equal(res.body.wohnungen.filter((w: { projektId: string }) => w.projektId === p.id).length, p.wohnungCount);
      assert.equal(res.body.zaehler.filter((z: { projektId: string }) => z.projektId === p.id).length, p.zaehlerCount);
    }
    assert.ok(res.body.projekte.every((p: { kundeName: unknown; konto: unknown }) => p.kundeName !== undefined && p.konto !== undefined));
    assert.ok(res.body.kunden.every((k: object) => !("userId" in k)));
    assert.ok(res.body.stromvertraege.length > 0);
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

  test("deleting a Projekt removes its Wohnungen and Zähler and keeps the Kunde", async () => {
    const kundeId = (await call("GET", "/kunde", mueller)).body.id;
    const created = (await call("POST", `/admin/kunden/${kundeId}/projekte`, admin, { projektname: "Wird gelöscht" })).body;
    const wohnung = (await call("POST", `/projekte/${created.id}/wohnungen`, admin, { bezeichnung: "WE 1" })).body;
    await call("POST", `/projekte/${created.id}/zaehler`, admin, { art: "unterzaehler", wohnungId: wohnung.id });

    assert.equal((await call("DELETE", `/admin/projekte/${created.id}`, admin)).status, 204);
    assert.equal((await call("GET", `/projekte/${created.id}`, admin)).status, 404);
    assert.equal((await call("DELETE", `/admin/projekte/${created.id}`, admin)).status, 404);
    assert.equal((await call("GET", `/admin/kunden/${kundeId}`, admin)).status, 200);
    const left = await pool.query(
      "select (select count(*)::int from wohnung where projekt_id = $1) + (select count(*)::int from zaehler where projekt_id = $1) as n",
      [created.id],
    );
    assert.equal(left.rows[0].n, 0);
    const audit = await pool.query("select aktion from audit_log where entitaet = 'projekt' and entitaet_id = $1 order by at", [created.id]);
    assert.deepEqual(audit.rows.map((r) => r.aktion), ["anlegen", "loeschen"]);
  });

  test("a Projekt with Stromverträge cannot be deleted", async () => {
    assert.deepEqual((await call("DELETE", `/admin/projekte/${muellerProjekt.id}`, admin)).body, { error: "in_use" });
    assert.equal((await call("GET", `/projekte/${muellerProjekt.id}`, mueller)).status, 200);
  });

  test("Abrechnungen are empty until the billing data arrives", async () => {
    assert.deepEqual((await call("GET", `/projekte/${muellerProjekt.id}/abrechnungen`, mueller)).body, []);
  });
});

describe("account linking", () => {
  const email = `neu-${randomUUID().slice(0, 8)}@example.test`;
  const userId = randomUUID();
  let kundeId: string;

  test("an admin creates a Kunde and a Projekt", async () => {
    kundeId = (await call("POST", "/admin/kunden", admin, { vorname: "Eva", nachname: "Neu", email })).body.id;
    assert.equal((await call("POST", `/admin/kunden/${kundeId}/projekte`, admin, { projektname: "Neubau" })).status, 201);
  });

  test("a sign-up with another email is not linked", async () => {
    const other = randomUUID();
    await pool.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [other, "jemand@example.test"]);
    assert.equal((await call("POST", "/konto/verknuepfen", await token(other, "jemand@example.test"))).status, 404);
  });

  test("the sign-up with the Kunde's email is linked once and then sees the Projekt", async () => {
    await pool.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [userId, email]);
    const session = await token(userId, email);
    assert.equal((await call("POST", "/konto/verknuepfen", session)).status, 201);
    assert.equal((await call("POST", "/konto/verknuepfen", session)).status, 409);
    const projekte = await call("GET", "/projekte", session);
    assert.deepEqual(projekte.body.map((p: { projektname: string }) => p.projektname), ["Neubau"]);
  });

  test("a second login with the same email cannot take over the Kunde", async () => {
    const second = randomUUID();
    await pool.query("insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())", [second, email]);
    assert.equal((await call("POST", "/konto/verknuepfen", await token(second, email))).status, 404);
  });

  test("an unconfirmed email cannot claim a Kunde, even with email_verified set in its token", async () => {
    const attacker = randomUUID();
    const target = "unbestaetigt@example.test";
    assert.equal((await call("POST", "/admin/kunden", admin, { vorname: "Ute", nachname: "Offen", email: target })).status, 201);
    await pool.query("insert into auth.users (id, email) values ($1, $2)", [attacker, target]);
    const forged = await signLocalToken(config, { userId: attacker, email: target, aal2: false });
    assert.equal((await call("POST", "/konto/verknuepfen", forged)).status, 403);
  });

  test("without a token the endpoint is closed", async () => {
    assert.equal((await call("POST", "/konto/verknuepfen")).status, 401);
  });
});

describe("demo logins", () => {
  test("a demo token works like a Supabase token", async () => {
    const login = await call("POST", "/demo/login", undefined, { persona: "berger" });
    const me = await call("GET", "/me", login.body.accessToken);
    assert.equal(me.body.kunde.firma, "Berger Hausverwaltung GmbH");
  });
});
