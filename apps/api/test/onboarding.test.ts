import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import { berechneAbschlag } from "@d4d/shared";
import type pg from "pg";
import { createApp } from "../src/app";
import { createTokenVerifier, signLocalToken } from "../src/auth/token";
import { loadConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";
import { abschlagAus } from "../src/services/stromvertrag";
import { createIsolatedDatabase } from "./isolated-db";

/* Onboarding routes on their own seeded database: Zähler, Belegungen, Stromverträge, standard conditions, installation. */

type Json = Record<string, unknown> & { id: string };

let pool: pg.Pool;
let server: Server;
let base: string;
let dropDatabase: () => Promise<void>;
let admin: string;
let mueller: string;
let projektId: string;
let counter = 0;

async function call(method: string, path: string, auth: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${auth}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const P = (suffix = "") => `/projekte/${projektId}${suffix}`;

async function newZaehler(extra: object = {}): Promise<string> {
  const res = await call("POST", P("/zaehler"), mueller, { bezeichnung: `Whg Test ${++counter}`, ...extra });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.id;
}

async function newVertrag(body: object): Promise<Json> {
  const res = await call("POST", P("/stromvertraege"), mueller, body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

const mieter = (von: string, vorname = "Lena") => ({ vorname, nachname: "Beispiel", email: "", rechnungsadresse: "", von });

async function standard() {
  const p = (await call("GET", P(), admin)).body;
  return { pvArbeitspreis: p.pvArbeitspreisDefault, reststrompreis: p.reststrompreisDefault, grundgebuehr: p.grundgebuehrDefault, pvAnteil: p.pvAnteilPrognose };
}

before(async () => {
  const isolated = await createIsolatedDatabase(`onboarding_${process.pid}`);
  dropDatabase = isolated.drop;
  const config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: isolated.url,
    SUPABASE_JWT_SECRET: "test-secret-test-secret-test-secret-1234",
    DEMO_LOGINS: "true",
  });
  const created = createDb(config.DATABASE_URL);
  pool = created.pool;
  server = createApp(config, created.db, createTokenVerifier(config)).listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
  const sign = (p: { userId: string; email: string }, aal2: boolean) => signLocalToken(config, { userId: p.userId, email: p.email, aal2 });
  admin = await sign(DEMO_PERSONAS.admin, true);
  mueller = await sign(DEMO_PERSONAS.mueller, false);
  [{ id: projektId }] = (await call("GET", "/projekte", mueller)).body;
});

after(async () => {
  server.close();
  await pool.end();
  await dropDatabase();
});

describe("Abschlag on a new contract", () => {
  test("is calculated from the estimated consumption, the copied prices and the Projekt's PV share", async () => {
    const s = await standard();
    const vertrag = await newVertrag({ zaehlerId: await newZaehler(), verbrauchGeschaetztKwh: 2100 });
    assert.deepEqual([vertrag.pvArbeitspreis, vertrag.reststrompreis, vertrag.grundgebuehr], [s.pvArbeitspreis, s.reststrompreis, s.grundgebuehr]);
    assert.equal(vertrag.monatlicherAbschlag, berechneAbschlag({ verbrauchKwh: 2100, ...s }));
    assert.equal(vertrag.abschlagManuell, false);
  });

  test("stays empty while the consumption is unknown", async () => {
    const vertrag = await newVertrag({ zaehlerId: await newZaehler() });
    assert.equal(vertrag.monatlicherAbschlag, null);
  });

  test("a sent Abschlag counts as typed by hand", async () => {
    const vertrag = await newVertrag({ zaehlerId: await newZaehler(), verbrauchGeschaetztKwh: 2100, monatlicherAbschlag: 70 });
    assert.deepEqual([vertrag.monatlicherAbschlag, vertrag.abschlagManuell], [70, true]);
  });

  test("the helper needs every input, including the PV share", () => {
    const v = { verbrauchGeschaetztKwh: 1800, pvArbeitspreis: 0.27, reststrompreis: 0.31, grundgebuehr: 10 };
    assert.equal(abschlagAus(v, 0.6), 53);
    assert.equal(abschlagAus(v, null), null);
    assert.equal(abschlagAus({ ...v, verbrauchGeschaetztKwh: null }, 0.6), null);
  });
});

describe("standard conditions are copied, never referenced", () => {
  test("changing them leaves existing contracts as they are; the next contract copies the new values", async () => {
    const before = await newVertrag({ zaehlerId: await newZaehler(), verbrauchGeschaetztKwh: 1500 });
    const changed = await call("PATCH", P(), mueller, { pvArbeitspreisDefault: 0.25, grundgebuehrDefault: 12 });
    assert.equal(changed.status, 200);
    const pvAnteil = await call("PATCH", P(), admin, { pvAnteilPrognose: 0.7 });
    assert.equal(pvAnteil.status, 200);

    const list = (await call("GET", P("/stromvertraege"), mueller)).body as Json[];
    const unchanged = list.find((v) => v.id === before.id)!;
    for (const key of ["pvArbeitspreis", "grundgebuehr", "monatlicherAbschlag"]) assert.equal(unchanged[key], before[key], key);

    const after = await newVertrag({ zaehlerId: await newZaehler(), verbrauchGeschaetztKwh: 1500 });
    assert.deepEqual([after.pvArbeitspreis, after.grundgebuehr], [0.25, 12]);
    assert.equal(after.monatlicherAbschlag, berechneAbschlag({ ...(await standard()), verbrauchKwh: 1500 }));
  });

  test("a kunde may not set the PV share, an admin may not set it above 1", async () => {
    assert.equal((await call("PATCH", P(), mueller, { pvAnteilPrognose: 0.5 })).status, 400);
    assert.equal((await call("PATCH", P(), admin, { pvAnteilPrognose: 1.2 })).status, 400);
  });
});

describe("changing a contract", () => {
  test("prices are locked until preiseAbweichend unlocks them; switching it off copies the standard again", async () => {
    const vertrag = await newVertrag({ zaehlerId: await newZaehler(), verbrauchGeschaetztKwh: 1200 });
    const path = P(`/stromvertraege/${vertrag.id}`);
    assert.deepEqual((await call("PATCH", path, mueller, { pvArbeitspreis: 0.2 })).body, { error: "preise_gesperrt" });

    const unlocked = await call("PATCH", path, mueller, { preiseAbweichend: true, pvArbeitspreis: 0.2 });
    assert.equal(unlocked.status, 200);
    assert.equal(unlocked.body.pvArbeitspreis, 0.2);
    assert.equal(unlocked.body.monatlicherAbschlag, berechneAbschlag({ ...(await standard()), pvArbeitspreis: 0.2, verbrauchKwh: 1200 }));

    const relocked = await call("PATCH", path, mueller, { preiseAbweichend: false });
    assert.equal(relocked.body.pvArbeitspreis, (await standard()).pvArbeitspreis);
  });

  test("a form that sends every field unchanged changes nothing, and a status change keeps the Abschlag", async () => {
    const vertrag = await newVertrag({ zaehlerId: await newZaehler(), verbrauchGeschaetztKwh: 1200 });
    const path = P(`/stromvertraege/${vertrag.id}`);
    await call("PATCH", P(), admin, { pvAnteilPrognose: 0.4 });
    const { pvArbeitspreis, reststrompreis, grundgebuehr, verbrauchGeschaetztKwh, monatlicherAbschlag } = vertrag;
    const res = await call("PATCH", path, mueller, {
      status: "unterschrieben", pvArbeitspreis, reststrompreis, grundgebuehr, verbrauchGeschaetztKwh, monatlicherAbschlag, abschlagManuell: false, preiseAbweichend: false,
    });
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.status, res.body.monatlicherAbschlag], ["unterschrieben", monatlicherAbschlag]);
    const audit = (await call("GET", `/admin/projekte/${projektId}/audit`, admin)).body as Json[];
    assert.deepEqual(audit[0].changes, ["status"]);
  });

  test("a new consumption recalculates the Abschlag; a hand-typed one is never recalculated", async () => {
    const vertrag = await newVertrag({ zaehlerId: await newZaehler(), verbrauchGeschaetztKwh: 1200 });
    const path = P(`/stromvertraege/${vertrag.id}`);
    const recalculated = await call("PATCH", path, mueller, { verbrauchGeschaetztKwh: 2400 });
    assert.equal(recalculated.body.monatlicherAbschlag, berechneAbschlag({ ...(await standard()), verbrauchKwh: 2400 }));

    const manual = await call("PATCH", path, mueller, { monatlicherAbschlag: 99 });
    assert.deepEqual([manual.body.monatlicherAbschlag, manual.body.abschlagManuell], [99, true]);
    const kept = await call("PATCH", path, mueller, { verbrauchGeschaetztKwh: 3000 });
    assert.equal(kept.body.monatlicherAbschlag, 99);

    const back = await call("PATCH", path, mueller, { abschlagManuell: false });
    assert.equal(back.body.monatlicherAbschlag, berechneAbschlag({ ...(await standard()), verbrauchKwh: 3000 }));
  });
});

describe("tenants and tenant change", () => {
  test("a first tenant takes over the meter's unsigned draft contract; a second running tenant is refused", async () => {
    const zaehlerId = await newZaehler();
    const draft = await newVertrag({ zaehlerId, belegungId: null });
    const tenancy = await call("POST", P(`/zaehler/${zaehlerId}/belegungen`), mueller, mieter("2026-01-01"));
    assert.equal(tenancy.status, 201);
    assert.equal(tenancy.body.email, null);
    const list = (await call("GET", P("/stromvertraege"), mueller)).body as Json[];
    assert.equal(list.find((v) => v.id === draft.id)?.belegungId, tenancy.body.id);

    const second = await call("POST", P(`/zaehler/${zaehlerId}/belegungen`), mueller, mieter("2026-02-01", "Mara"));
    assert.deepEqual([second.status, second.body.error], [409, "conflict"]);
  });

  test("a signed owner contract keeps the owner as counterparty", async () => {
    const zaehlerId = await newZaehler();
    const owner = await newVertrag({ zaehlerId, belegungId: null, status: "unterschrieben" });
    await call("POST", P(`/zaehler/${zaehlerId}/belegungen`), mueller, mieter("2026-01-01"));
    const list = (await call("GET", P("/stromvertraege"), mueller)).body as Json[];
    assert.equal(list.find((v) => v.id === owner.id)?.belegungId, null);
  });

  test("a Mieterwechsel ends the old tenancy and contract and keeps both in the history", async () => {
    const zaehlerId = await newZaehler();
    const first = (await call("POST", P(`/zaehler/${zaehlerId}/belegungen`), mueller, mieter("2025-07-01"))).body;
    const old = await newVertrag({ zaehlerId, belegungId: first.id, von: "2025-07-01", verbrauchGeschaetztKwh: 1900, status: "unterschrieben" });

    const res = await call("POST", P(`/zaehler/${zaehlerId}/mieterwechsel`), mueller, { bis: "2026-03-31", neu: mieter("2026-04-01", "Jan") });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual([res.body.beendet.id, res.body.beendet.bis], [first.id, "2026-03-31"]);
    assert.deepEqual([res.body.vertragBeendet.id, res.body.vertragBeendet.bis], [old.id, "2026-03-31"]);
    const neu = res.body.vertragNeu;
    assert.deepEqual([neu.belegungId, neu.von, neu.bis, neu.status, neu.verbrauchGeschaetztKwh], [res.body.neu.id, "2026-04-01", null, "nicht_erstellt", 1900]);
    assert.equal(neu.monatlicherAbschlag, berechneAbschlag({ ...(await standard()), verbrauchKwh: 1900 }));

    const belegungen = ((await call("GET", P("/belegungen"), mueller)).body as Json[]).filter((b) => b.zaehlerId === zaehlerId);
    assert.deepEqual(belegungen.map((b) => [b.vorname, b.bis]), [["Lena", "2026-03-31"], ["Jan", null]]);
    const vertraege = ((await call("GET", P("/stromvertraege"), mueller)).body as Json[]).filter((v) => v.zaehlerId === zaehlerId);
    assert.deepEqual(vertraege.map((v) => [(v.mieter as Json).vorname, v.bis]), [["Lena", "2026-03-31"], ["Jan", null]]);
  });

  test("a Mieterwechsel needs a tenant and a move-in after the move-out", async () => {
    const zaehlerId = await newZaehler();
    assert.deepEqual((await call("POST", P(`/zaehler/${zaehlerId}/mieterwechsel`), mueller, { bis: "2026-03-31", neu: mieter("2026-04-01") })).body, {
      error: "kein_mieter",
    });
    await call("POST", P(`/zaehler/${zaehlerId}/belegungen`), mueller, mieter("2025-07-01"));
    assert.equal((await call("POST", P(`/zaehler/${zaehlerId}/mieterwechsel`), mueller, { bis: "2026-03-31", neu: mieter("2026-03-31") })).status, 400);
  });

  test("ending a tenancy also ends the meter's running contract, once", async () => {
    const zaehlerId = await newZaehler();
    const tenancy = (await call("POST", P(`/zaehler/${zaehlerId}/belegungen`), mueller, mieter("2025-07-01"))).body;
    const vertrag = await newVertrag({ zaehlerId, belegungId: tenancy.id, von: "2025-07-01" });
    const path = P(`/belegungen/${tenancy.id}/beenden`);
    assert.equal((await call("POST", path, mueller, { bis: "2026-06-30" })).body.bis, "2026-06-30");
    const list = (await call("GET", P("/stromvertraege"), mueller)).body as Json[];
    assert.equal(list.find((v) => v.id === vertrag.id)?.bis, "2026-06-30");
    assert.deepEqual((await call("POST", path, mueller, { bis: "2026-07-31" })).body, { error: "bereits_beendet" });
  });

  test("an end before the start is refused by the period rule", async () => {
    const zaehlerId = await newZaehler();
    const tenancy = (await call("POST", P(`/zaehler/${zaehlerId}/belegungen`), mueller, mieter("2026-05-01"))).body;
    const res = await call("POST", P(`/belegungen/${tenancy.id}/beenden`), mueller, { bis: "2026-04-30" });
    assert.deepEqual([res.status, res.body.constraint], [400, "belegung_period"]);
  });

  test("an anonymised tenancy cannot be edited, and tenant writes are in the change log", async () => {
    const belegungen = (await call("GET", P("/belegungen"), mueller)).body as Json[];
    const anonymised = belegungen.find((b) => b.anonymisiertAt !== null)!;
    assert.deepEqual((await call("PATCH", P(`/belegungen/${anonymised.id}`), mueller, { vorname: "Wieder" })).body, { error: "anonymisiert" });

    const running = belegungen.find((b) => b.bis === null)!;
    assert.equal((await call("PATCH", P(`/belegungen/${running.id}`), mueller, { email: "neu@example.test" })).body.email, "neu@example.test");
    const [entry] = (await call("GET", `/admin/projekte/${projektId}/audit`, admin)).body as Json[];
    assert.deepEqual([entry.entitaet, entry.entitaetId, entry.changes], ["belegung", running.id, ["email"]]);
  });
});

describe("installation", () => {
  test("a kunde keeps the date and to-dos and reports completion; the answer is the kunde view", async () => {
    const saved = await call("PATCH", P(), mueller, { installationTermin: "2027-02-15", installationTodos: ["installation_pv", "hauptzaehler_z1"] });
    assert.deepEqual([saved.body.installationTermin, saved.body.installationTodos], ["2027-02-15", ["installation_pv", "hauptzaehler_z1"]]);
    const gemeldet = await call("POST", P("/installation/melden"), mueller);
    assert.equal(gemeldet.status, 200);
    assert.ok(Date.parse(gemeldet.body.installationGemeldetAt) > Date.now() - 60_000);
    assert.equal("vertragsstatus" in gemeldet.body, false);
  });

  test("unknown or repeated to-dos and a body on melden are refused", async () => {
    assert.equal((await call("PATCH", P(), mueller, { installationTodos: ["kaffee"] })).status, 400);
    assert.equal((await call("PATCH", P(), mueller, { installationTodos: ["installation_pv", "installation_pv"] })).status, 400);
    assert.equal((await call("POST", P("/installation/melden"), mueller, { gemeldetAt: "2020-01-01" })).status, 400);
  });

  test("only an admin sets the installation status", async () => {
    assert.equal((await call("PATCH", P(), mueller, { installationStatus: "abgeschlossen" })).status, 400);
    const res = await call("PATCH", P(), admin, { installationStatus: "pruefung" });
    assert.equal(res.body.installationStatus, "pruefung");
    assert.equal((await call("GET", P(), mueller)).body.installationStatus, "pruefung");
  });
});

describe("feedback round 2026-12-07", () => {
  test("only an admin sets the Sendungsnummer; the kunde reads it", async () => {
    assert.equal((await call("PATCH", P(), mueller, { installationSendungsnummer: "00340434161094042557" })).status, 400);
    assert.equal((await call("PATCH", P(), admin, { installationSendungsnummer: "x".repeat(101) })).status, 400);
    assert.equal((await call("PATCH", P(), admin, { installationSendungsnummer: "00340434161094042557" })).status, 200);
    assert.equal((await call("GET", P(), mueller)).body.installationSendungsnummer, "00340434161094042557");
  });

  test("a Zähler can be a Hutschienenzähler", async () => {
    const id = await newZaehler({ bauart: "hutschiene" });
    const list = (await call("GET", P("/zaehler"), mueller)).body as Json[];
    assert.equal(list.find((z) => z.id === id)!.bauart, "hutschiene");
  });

  test("a kunde deletes an unsigned contract but not a signed one; the tenant stays", async () => {
    const zaehlerId = await newZaehler();
    const tenant = await call("POST", P(`/zaehler/${zaehlerId}/belegungen`), mueller, mieter("2026-05-01"));
    assert.equal(tenant.status, 201, JSON.stringify(tenant.body));
    const draft = await newVertrag({ zaehlerId, belegungId: tenant.body.id, status: "wartet_auf_unterschrift" });
    assert.equal((await call("DELETE", P(`/stromvertraege/${draft.id}`), mueller)).status, 204);
    assert.equal(((await call("GET", P("/belegungen"), mueller)).body as Json[]).some((b) => b.id === tenant.body.id), true);

    const signed = await newVertrag({ zaehlerId: await newZaehler(), status: "unterschrieben", von: "2026-06-01" });
    const refused = await call("DELETE", P(`/stromvertraege/${signed.id}`), mueller);
    assert.deepEqual([refused.status, refused.body.error], [409, "vertrag_unterschrieben"]);
    assert.equal((await call("DELETE", P(`/stromvertraege/${signed.id}`), admin)).status, 204);
  });

  test("a kunde cannot unsign a signed contract to delete it afterwards; the admin can", async () => {
    const signed = await newVertrag({ zaehlerId: await newZaehler(), status: "unterschrieben", von: "2026-06-01" });
    const downgrade = await call("PATCH", P(`/stromvertraege/${signed.id}`), mueller, { status: "wartet_auf_unterschrift" });
    assert.deepEqual([downgrade.status, downgrade.body.error], [409, "vertrag_unterschrieben"]);
    assert.equal((await call("DELETE", P(`/stromvertraege/${signed.id}`), mueller)).status, 409);
    assert.equal((await call("PATCH", P(`/stromvertraege/${signed.id}`), mueller, { verbrauchGeschaetztKwh: 2500 })).status, 200);
    assert.equal((await call("PATCH", P(`/stromvertraege/${signed.id}`), admin, { status: "wartet_auf_unterschrift" })).status, 200);
  });

  test("applying the standard conditions updates running contracts without abweichende Preise and keeps manual Abschläge", async () => {
    await call("PATCH", P(), admin, { pvArbeitspreisDefault: 0.24, reststrompreisDefault: 0.32, grundgebuehrDefault: 9, pvAnteilPrognose: 0.6 });
    const formel = await newVertrag({ zaehlerId: await newZaehler(), verbrauchGeschaetztKwh: 2000 });
    const manuell = await newVertrag({ zaehlerId: await newZaehler(), verbrauchGeschaetztKwh: 2000, monatlicherAbschlag: 99 });
    const abweichend = await newVertrag({ zaehlerId: await newZaehler(), preiseAbweichend: true, pvArbeitspreis: 0.2, reststrompreis: 0.3, grundgebuehr: 5 });
    const beendet = await newVertrag({ zaehlerId: await newZaehler(), von: "2025-01-01", bis: "2025-12-31" });

    assert.equal((await call("PATCH", P(), mueller, { pvArbeitspreisDefault: 0.26, grundgebuehrDefault: 11 })).status, 200);
    assert.equal((await call("POST", P("/konditionen/uebernehmen"), mueller, { alle: true })).status, 400);
    const res = await call("POST", P("/konditionen/uebernehmen"), mueller, {});
    assert.equal(res.status, 200);
    assert.ok(res.body.aktualisiert >= 2);

    const byId = new Map(((await call("GET", P("/stromvertraege"), mueller)).body as Json[]).map((v) => [v.id, v]));
    const f = byId.get(formel.id)!;
    assert.deepEqual([f.pvArbeitspreis, f.grundgebuehr], [0.26, 11]);
    assert.equal(f.monatlicherAbschlag, berechneAbschlag({ ...(await standard()), verbrauchKwh: 2000 }));
    const m = byId.get(manuell.id)!;
    assert.deepEqual([m.pvArbeitspreis, m.monatlicherAbschlag], [0.26, 99]);
    assert.equal(byId.get(abweichend.id)!.pvArbeitspreis, 0.2);
    assert.equal(byId.get(beendet.id)!.pvArbeitspreis, beendet.pvArbeitspreis);

    const again = await call("POST", P("/konditionen/uebernehmen"), mueller, {});
    assert.equal(again.body.aktualisiert, 0);
  });

  test("applying the standard conditions keeps an Abschlag the formula cannot compute", async () => {
    await call("PATCH", P(), admin, { pvArbeitspreisDefault: 0.24, reststrompreisDefault: 0.32, grundgebuehrDefault: 9, pvAnteilPrognose: 0.6 });
    const formel = await newVertrag({ zaehlerId: await newZaehler(), verbrauchGeschaetztKwh: 2000 });
    assert.notEqual(formel.monatlicherAbschlag, null);

    assert.equal((await call("PATCH", P(), admin, { pvAnteilPrognose: null, grundgebuehrDefault: 12 })).status, 200);
    assert.equal((await call("POST", P("/konditionen/uebernehmen"), mueller, {})).status, 200);
    const v = ((await call("GET", P("/stromvertraege"), mueller)).body as Json[]).find((x) => x.id === formel.id)!;
    assert.deepEqual([v.grundgebuehr, v.monatlicherAbschlag], [12, formel.monatlicherAbschlag]);
    await call("PATCH", P(), admin, { pvAnteilPrognose: 0.6 });
  });
});
