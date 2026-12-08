import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import { abrechnungsbereitschaftSchema, bereitschaftSummarySchema } from "@d4d/shared";
import { SignJWT } from "jose";
import { createApp } from "../src/app";
import { createTokenVerifier, signLocalToken } from "../src/auth/token";
import { loadConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";
import { vertragsstatus } from "../src/db/schema";
import { journeyOf } from "../src/services/projekt";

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

describe("Abrechnungsbereitschaft", () => {
  const path = () => `/admin/projekte/${muellerProjekt.id}/abrechnungsbereitschaft`;

  test("is admin only: a kunde gets 403, even for their own Projekt", async () => {
    assert.equal((await call("GET", path(), mueller)).status, 403);
  });

  test("an admin gets the checklist of a seeded Projekt", async () => {
    const res = await call("GET", path(), admin);
    assert.equal(res.status, 200);
    const result = abrechnungsbereitschaftSchema.parse(res.body);
    assert.equal(result.projektId, muellerProjekt.id);
    assert.equal(result.checks.length, 12);
    // Lindenweg 3 has no Summenzähler and its contracts have no Rechnungsadresse in the seed.
    const statusOf = (key: string) => result.checks.find((c) => c.key === key)?.status;
    assert.deepEqual([statusOf("vertragsstatus"), statusOf("summenzaehler"), statusOf("wohnungVertrag")], ["ok", "offen", "offen"]);
    assert.equal(result.status, "offen");
    assert.equal(result.offeneBlocker, result.checks.filter((c) => c.status === "offen").length);
  });

  test("the admin lists carry the same badge as the checklist", async () => {
    const detail = abrechnungsbereitschaftSchema.parse((await call("GET", path(), admin)).body);
    const badge = { status: detail.status, offeneBlocker: detail.offeneBlocker, warnungen: detail.warnungen };
    const list = (await call("GET", "/admin/projekte", admin)).body as { id: string; bereitschaft: unknown }[];
    const overview = (await call("GET", "/admin/uebersicht", admin)).body.projekte as { id: string; bereitschaft: unknown }[];
    assert.deepEqual(list.find((p) => p.id === muellerProjekt.id)?.bereitschaft, badge);
    assert.deepEqual(overview.find((p) => p.id === muellerProjekt.id)?.bereitschaft, badge);
    assert.ok(list.every((p) => bereitschaftSummarySchema.safeParse(p.bereitschaft).success));
  });
});

describe("ownership", () => {
  test("a landlord lists only their own buildings", async () => {
    assert.equal((await call("GET", "/projekte", mueller)).body.length, 1);
    assert.equal((await call("GET", "/projekte", berger)).body.length, 2);
  });

  test("a landlord's list counts the Wohnungen and Zähler of each building (#40)", async () => {
    for (const p of (await call("GET", "/projekte", berger)).body as { id: string; wohnungCount: number; zaehlerCount: number }[]) {
      assert.equal(p.wohnungCount, (await call("GET", `/projekte/${p.id}/wohnungen`, berger)).body.length);
      assert.equal(p.zaehlerCount, (await call("GET", `/projekte/${p.id}/zaehler`, berger)).body.length);
    }
  });

  test("the admin Kunde list counts each landlord's Projekte (#40)", async () => {
    const kunden = (await call("GET", "/admin/kunden", admin)).body as { email: string; projektCount: number }[];
    assert.equal(kunden.find((k) => k.email === DEMO_PERSONAS.berger.email)?.projektCount, 2);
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
    const res = await call("POST", `/projekte/${muellerProjekt.id}/zaehler`, admin, { bezeichnung: "WE", art: "unterzaehler", wohnungId: bergerWohnung.id });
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
    const res = await call("PATCH", `/projekte/${muellerProjekt.id}`, mueller, { grundgebuehrDefault: 9.9 });
    assert.equal(res.status, 200);
    assert.equal(res.body.grundgebuehrDefault, 9.9);
    const audit = await call("GET", `/admin/projekte/${muellerProjekt.id}/audit`, admin);
    assert.deepEqual(audit.body[0].changes, ["grundgebuehrDefault"]);
    assert.equal(audit.body[0].actorRole, "kunde");
  });

  test("a new Stromvertrag copies the standard conditions", async () => {
    const zaehler = (await call("POST", `/projekte/${muellerProjekt.id}/zaehler`, mueller, { bezeichnung: "WE 4, Anbau" })).body;
    const vertrag = await call("POST", `/projekte/${muellerProjekt.id}/stromvertraege`, mueller, { zaehlerId: zaehler.id, von: "2026-12-01" });
    assert.equal(vertrag.status, 201);
    const { pvArbeitspreis, grundgebuehr, status, belegungId } = vertrag.body;
    assert.deepEqual([pvArbeitspreis, grundgebuehr, status, belegungId], [0.27, 9.9, "nicht_erstellt", null]);
  });

  test("a contract cannot take the Belegung of another Zähler", async () => {
    const [mitMieter] = ((await call("GET", `/projekte/${muellerProjekt.id}/stromvertraege`, mueller)).body as Json[]).filter((v) => v.belegungId);
    const zaehler = (await call("POST", `/projekte/${muellerProjekt.id}/zaehler`, mueller, { bezeichnung: "Wärmepumpe" })).body;
    const res = await call("POST", `/projekte/${muellerProjekt.id}/stromvertraege`, mueller, { zaehlerId: zaehler.id, belegungId: mitMieter.belegungId });
    assert.equal(res.status, 409);
  });

  test("a Wohnung with tenant history cannot be deleted", async () => {
    const [wohnung] = (await call("GET", `/projekte/${muellerProjekt.id}/wohnungen`, mueller)).body;
    assert.equal((await call("DELETE", `/projekte/${muellerProjekt.id}/wohnungen/${wohnung.id}`, mueller)).status, 409);
  });

  test("only ended contracts can be anonymised, and only by an admin", async () => {
    const vertraege = (await call("GET", `/projekte/${muellerProjekt.id}/stromvertraege`, admin)).body as Json[];
    const running = vertraege.find((v) => v.bis === null)!;
    const path = `/projekte/${muellerProjekt.id}/stromvertraege/${running.id}/anonymisieren`;
    assert.equal((await call("POST", path, mueller)).status, 403);
    assert.deepEqual((await call("POST", path, admin)).body, { error: "vertrag_laeuft_noch" });
  });

  test("deleting a Projekt removes its Wohnungen and Zähler and keeps the Kunde", async () => {
    const kundeId = (await call("GET", "/kunde", mueller)).body.id;
    const created = (await call("POST", `/admin/kunden/${kundeId}/projekte`, admin, { projektname: "Wird gelöscht" })).body;
    const wohnung = (await call("POST", `/projekte/${created.id}/wohnungen`, admin, { bezeichnung: "WE 1" })).body;
    await call("POST", `/projekte/${created.id}/zaehler`, admin, { bezeichnung: "WE 1", art: "unterzaehler", wohnungId: wohnung.id });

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

describe("kunde view of a Projekt", () => {
  const ADMIN_ONLY = ["vertragsstatus", "strompreismodell", "serviceModell", "unterschriftAuftrag", "messstellenbetreiber", "gatewayTyp", "gatewaySeriennummer"];
  const assertNoAdminFields = (row: Json) => {
    for (const key of ADMIN_ONLY) assert.ok(!(key in row), `kunde received ${key}`);
  };

  test("the Projekt list carries the journey step and the unlock flag, not the Vertragsstatus", async () => {
    const list = (await call("GET", "/projekte", berger)).body as Json[];
    assert.equal(list.length, 2);
    list.forEach(assertNoAdminFields);
    const bySchritt = list.map((p) => [p.schritt, p.portalFreigeschaltet]).sort();
    assert.deepEqual(bySchritt, [[4, false], [5, true]]);
  });

  test("GET and PATCH of one Projekt return the kunde view to a kunde", async () => {
    const got = await call("GET", `/projekte/${muellerProjekt.id}`, mueller);
    assertNoAdminFields(got.body);
    assert.deepEqual([got.body.schritt, got.body.schrittLabel, got.body.portalFreigeschaltet], [5, "Kundenportal", true]);
    const patched = await call("PATCH", `/projekte/${muellerProjekt.id}`, mueller, { kundeNotiz: "Bitte vorher klingeln" });
    assert.equal(patched.status, 200);
    assertNoAdminFields(patched.body);
    assert.equal(patched.body.kundeNotiz, "Bitte vorher klingeln");
  });

  test("every Vertragsstatus maps to one kunde step, and only Kundenportal and later unlock", () => {
    const steps = vertragsstatus.enumValues.map((status) => journeyOf(status));
    assert.deepEqual(steps.map((s) => s.schritt), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(steps.map((s) => s.portalFreigeschaltet), [false, false, false, false, true, true]);
    assert.deepEqual(steps.map((s) => s.schrittLabel), ["Beauftragung", "Kickoff Call", "Mieterstromverträge", "Installation", "Kundenportal", "Jahresabrechnung"]);
    assert.deepEqual(journeyOf(null), { schritt: null, schrittLabel: null, portalFreigeschaltet: false });
  });

  test("an admin still gets the full row", async () => {
    const got = (await call("GET", `/projekte/${muellerProjekt.id}`, admin)).body as Json;
    assert.equal(got.vertragsstatus, "kundenportal");
    assert.equal(got.gatewayTyp, "PPC SMGw");
  });
});

describe("Zähler numbers that are unique across landlords", () => {
  const zaehlerPath = () => `/projekte/${muellerProjekt.id}/zaehler`;

  test("a landlord cannot set the D4D Zählernummer or the MeLo", async () => {
    for (const body of [{ zaehlernummerD4d: "1D4D9990001" }, { melo: "DE0000000000000000000000000000001" }]) {
      assert.equal((await call("POST", zaehlerPath(), mueller, { bezeichnung: "Allgemeinstrom", art: "allgemeinstrom", ...body })).status, 400);
      const [own] = (await call("GET", zaehlerPath(), mueller)).body as Json[];
      assert.equal((await call("PATCH", `${zaehlerPath()}/${own.id}`, mueller, body)).status, 400);
    }
  });

  test("a landlord can still set the old Zählernummer, and an admin both", async () => {
    assert.equal((await call("POST", zaehlerPath(), mueller, { bezeichnung: "Allgemeinstrom", zaehlernummerAlt: "1EMH9990001" })).status, 201);
    const res = await call("POST", zaehlerPath(), admin, { bezeichnung: "Allgemeinstrom", art: "allgemeinstrom", zaehlernummerD4d: "1D4D9990002", melo: "DE0000000000000000000000000000002" });
    assert.equal(res.status, 201);
  });
});

describe("registering a building", () => {
  const neuerKunde = () => ({ vorname: "Ida", nachname: "Anlage", email: `anlage-${randomUUID().slice(0, 8)}@example.test` });
  const kundenCount = async () => (await pool.query<{ n: number }>("select count(*)::int as n from kunde")).rows[0].n;

  test("a new Kunde and the building are created together", async () => {
    const res = await call("POST", "/admin/projekte", admin, { kunde: neuerKunde(), projekt: { objektStrasse: "Lindenweg", objektHausnummer: "4" } });
    assert.equal(res.status, 201);
    const owner = await pool.query("select email from kunde where id = $1", [res.body.kundeId]);
    assert.match(owner.rows[0].email, /^anlage-/);
  });

  test("a refused building leaves no new Kunde behind", async () => {
    const before = await kundenCount();
    const res = await call("POST", "/admin/projekte", admin, { kunde: neuerKunde(), projekt: { objektPlz: "123" } });
    assert.equal(res.status, 400);
    assert.equal(await kundenCount(), before);
  });

  test("a used email is 409 and stores nothing", async () => {
    const kunde = neuerKunde();
    assert.equal((await call("POST", "/admin/projekte", admin, { kunde, projekt: { projektname: "Erstes" } })).status, 201);
    const before = await kundenCount();
    const again = await call("POST", "/admin/projekte", admin, { kunde: { ...kunde, email: kunde.email.toUpperCase() }, projekt: { projektname: "Zweites" } });
    assert.equal(again.status, 409);
    assert.equal(await kundenCount(), before);
  });

  test("a building needs a name or a street on both routes", async () => {
    assert.equal((await call("POST", "/admin/projekte", admin, { kunde: neuerKunde(), projekt: {} })).status, 400);
    const kundeId = (await call("POST", "/admin/kunden", admin, neuerKunde())).body.id;
    const res = await call("POST", `/admin/kunden/${kundeId}/projekte`, admin, { projektname: "", objektOrt: "Berlin" });
    assert.equal(res.status, 400);
    assert.deepEqual(res.body.issues.map((i: { path: string }) => i.path), ["projektname"]);
  });

  test("a building cannot start at Kundenportal or later", async () => {
    const kundeId = (await call("POST", "/admin/kunden", admin, neuerKunde())).body.id;
    for (const vertragsstatus of ["kundenportal", "jahresabrechnung"]) {
      assert.equal((await call("POST", `/admin/kunden/${kundeId}/projekte`, admin, { projektname: "Zu früh", vertragsstatus })).status, 400);
    }
    assert.equal((await call("POST", `/admin/kunden/${kundeId}/projekte`, admin, { projektname: "Start", vertragsstatus: "installation" })).status, 201);
  });

  test("the same address twice for one landlord is 409 projekt_doppelt, for another landlord it is fine", async () => {
    const kundeId = (await call("POST", "/admin/kunden", admin, neuerKunde())).body.id;
    const path = `/admin/kunden/${kundeId}/projekte`;
    assert.equal((await call("POST", path, admin, { objektStrasse: "Hauptstraße", objektHausnummer: "12 a" })).status, 201);
    const again = await call("POST", path, admin, { objektStrasse: "hauptstr.", objektHausnummer: "12A" });
    assert.equal(again.status, 409);
    assert.equal(again.body.error, "projekt_doppelt");
    assert.equal((await call("POST", path, admin, { objektStrasse: "Hauptstraße", objektHausnummer: "14" })).status, 201);
    const other = (await call("POST", "/admin/kunden", admin, neuerKunde())).body.id;
    assert.equal((await call("POST", `/admin/kunden/${other}/projekte`, admin, { objektStrasse: "Hauptstraße", objektHausnummer: "12a" })).status, 201);
  });

  test("an unknown Kunde is 404", async () => {
    assert.equal((await call("POST", `/admin/kunden/${randomUUID()}/projekte`, admin, { projektname: "Niemand" })).status, 404);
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

describe("change log", () => {
  type AuditRow = { entitaet: string; entitaetId: string; aktion: string; actorRole: string; actorEmail: string; changes: string[]; at: string };
  type ListRow = { id: string; zuletztGeaendert: { at: string; actorEmail: string; actorRole: string } | null };
  const signInsOf = (rows: AuditRow[], userId: string) => rows.filter((r) => r.entitaet === "anmeldung" && r.entitaetId === userId);

  test("a sign-in is recorded once per session, with no changed fields", async () => {
    assert.equal((await call("POST", "/konto/anmeldung", berger)).status, 204);
    assert.equal((await call("POST", "/konto/anmeldung", berger)).status, 204);
    const rows = (await call("GET", "/admin/audit?actorRole=kunde", admin)).body as AuditRow[];
    const signIns = signInsOf(rows, DEMO_PERSONAS.berger.userId);
    assert.equal(signIns.length, 1);
    assert.deepEqual([signIns[0].aktion, signIns[0].actorEmail, signIns[0].changes], ["anmelden", DEMO_PERSONAS.berger.email, []]);
  });

  test("parallel sign-in calls of one user still write one row", async () => {
    await Promise.all([call("POST", "/konto/anmeldung", mueller), call("POST", "/konto/anmeldung", mueller)]);
    const rows = (await call("GET", "/admin/audit", admin)).body as AuditRow[];
    assert.equal(signInsOf(rows, DEMO_PERSONAS.mueller.userId).length, 1);
  });

  test("an admin without MFA is not recorded, and the route needs a token", async () => {
    const aal1 = await token(DEMO_PERSONAS.admin.userId, DEMO_PERSONAS.admin.email, false);
    assert.equal((await call("POST", "/konto/anmeldung", aal1)).status, 403);
    assert.equal((await call("POST", "/konto/anmeldung")).status, 401);
  });

  test("a kunde cannot read the portal-wide log", async () => {
    assert.equal((await call("GET", "/admin/audit", mueller)).status, 403);
    assert.equal((await call("GET", "/admin/audit?actorRole=kunde", berger)).status, 403);
  });

  test("the portal-wide log filters by actor role, pages and rejects an unknown role", async () => {
    assert.equal((await call("POST", "/konto/anmeldung", admin)).status, 204);
    const adminRows = (await call("GET", "/admin/audit?actorRole=admin", admin)).body as AuditRow[];
    assert.ok(adminRows.length > 0);
    assert.ok(adminRows.every((r) => r.actorRole === "admin"));
    assert.equal((await call("GET", "/admin/audit?actorRole=mieter", admin)).status, 400);
    const page = await call("GET", "/admin/audit?limit=1", admin);
    assert.equal(page.body.items.length, 1);
    assert.equal(typeof page.body.nextCursor, "string");
  });

  test("the landlord's own Kunde changes and sign-ins appear in the Projekt log", async () => {
    assert.equal((await call("PATCH", "/kunde", mueller, { telefon: "+49 30 0000042" })).status, 200);
    const rows = (await call("GET", `/admin/projekte/${muellerProjekt.id}/audit`, admin)).body as AuditRow[];
    assert.deepEqual([rows[0].entitaet, rows[0].aktion, rows[0].changes], ["kunde", "aendern", ["telefon"]]);
    assert.equal(signInsOf(rows, DEMO_PERSONAS.mueller.userId).length, 1);
    assert.ok(!rows.some((r) => r.entitaet === "anmeldung" && r.entitaetId !== DEMO_PERSONAS.mueller.userId), "another user's sign-in leaked");
    const paged = (await call("GET", `/admin/projekte/${muellerProjekt.id}/audit?limit=200`, admin)).body.items as AuditRow[];
    assert.deepEqual(paged, rows);
  });

  test("the admin lists carry the newest change of each Projekt", async () => {
    assert.equal((await call("PATCH", "/kunde", mueller, { telefon: "+49 30 0000043" })).status, 200);
    const newest = (await call("GET", `/admin/projekte/${muellerProjekt.id}/audit`, admin)).body[0] as AuditRow;
    const expected = { actorEmail: DEMO_PERSONAS.mueller.email, actorRole: "kunde", at: new Date(newest.at).toISOString() };
    const lastOf = (rows: ListRow[]) => {
      const last = rows.find((r) => r.id === muellerProjekt.id)?.zuletztGeaendert;
      return last && { ...last, at: new Date(last.at).toISOString() };
    };
    assert.deepEqual(lastOf((await call("GET", "/admin/projekte", admin)).body), expected);
    assert.deepEqual(lastOf((await call("GET", "/admin/projekte?limit=200", admin)).body.items), expected);
    assert.deepEqual(lastOf((await call("GET", "/admin/uebersicht", admin)).body.projekte), expected);
  });
});
