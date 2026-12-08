import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import {
  abrechnungsMonate,
  abrechnungsnummerPraefix,
  baueAbrechnungspositionen,
  berechneAbrechnungsposition,
  faelligeAbschlaege,
  type AbrechnungsQuelle,
  type Stromvertrag,
  zaehlerNachNummer,
} from "@d4d/shared";
import type pg from "pg";
import { createApp } from "../src/app";
import { createTokenVerifier, signLocalToken } from "../src/auth/token";
import { loadConfig } from "../src/config";
import { createDb } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";
import { createIsolatedDatabase } from "./isolated-db";

/* The billing run: the sheet's formulas as pure functions, then the admin routes on their own seeded database. */

/** First row of the sheet "Abrechnungen 2025", tab "Mieter Daten", with the name left out. */
const SHEET_ZEILE = {
  von: "2025-08-08",
  bis: "2025-12-31",
  anfangsstand: 0,
  endstand: 408.75,
  grundgebuehr: 12.5,
  pvArbeitspreis: 0.29,
  reststrompreis: 0.29,
  monatlicherAbschlag: 60,
  autarkie: 1,
  abschlaegeAnzahl: 5,
};

describe("billing formulas", () => {
  test("months count the share of days in the first and last month, as the sheet does", () => {
    assert.equal(Math.round(abrechnungsMonate("2025-08-08", "2025-12-31") * 100) / 100, 4.77);
    assert.equal(abrechnungsMonate("2026-01-01", "2026-12-31"), 12);
    assert.equal(abrechnungsMonate("2026-02-01", "2026-02-14"), 0.5);
    assert.equal(abrechnungsMonate("2026-03-02", "2026-03-01"), 0);
  });

  test("one Abschlag is due per calendar month the period touches", () => {
    assert.equal(faelligeAbschlaege("2025-08-08", "2025-12-31"), 5);
    assert.equal(faelligeAbschlaege("2026-01-01", "2026-12-31"), 12);
  });

  test("reproduces the sheet's row, with every line rounded to cents before the total", () => {
    const e = berechneAbrechnungsposition(SHEET_ZEILE);
    assert.equal(e.verbrauchKwh, 408.75);
    assert.equal(e.kostenPv, 118.54);
    assert.equal(e.kostenNetz, 0);
    assert.equal(e.kostenGrundgebuehr, 59.68);
    // The sheet shows 178.21 because it rounds only the total; a printed invoice has to add up line by line.
    assert.equal(e.kostenGesamt, 178.22);
    assert.equal(e.abschlaegeSumme, 300);
    assert.equal(e.saldo, 121.78);
    assert.equal(Math.round(e.verbrauchHochgerechnetKwh), 1027);
    // Sheet: 37.33 per month; the portal's Abschlag rule rounds up to whole euros (decided 2026-12-03).
    assert.equal(e.neuerAbschlag, 38);
  });

  test("splits PV and Netz by the Autarkie and prices each part", () => {
    const e = berechneAbrechnungsposition({ ...SHEET_ZEILE, endstand: 251.75, autarkie: 0.131873, pvArbeitspreis: 0.26, reststrompreis: 0.3351 });
    assert.equal(e.pvKwh, 33.199);
    assert.equal(e.netzKwh, 218.551);
    assert.equal(e.pvKwh + e.netzKwh, e.verbrauchKwh);
    assert.equal(e.kostenPv, 8.63);
    assert.equal(e.kostenNetz, 73.24);
  });

  test("invoice number prefix from year, Projekt name and the meter number's last four digits", () => {
    assert.equal(abrechnungsnummerPraefix(2025, "Testhaus", "1EBZ0000002645"), "AR-2025-TES-2645-");
    assert.equal(abrechnungsnummerPraefix(2026, "Öko Haus", "12 34"), "AR-2026-ÖKO-1234-");
    assert.equal(abrechnungsnummerPraefix(2026, "A1", "1234"), null);
    assert.equal(abrechnungsnummerPraefix(2026, "Haus", "123"), null);
  });
});

function vertrag(id: string, zaehlerId: string, extra: Partial<Stromvertrag> = {}): Stromvertrag {
  return {
    id,
    zaehlerId,
    belegungId: `b-${id}`,
    status: "unterschrieben",
    von: "2026-01-01",
    bis: null,
    pvArbeitspreis: 0.29,
    reststrompreis: 0.29,
    grundgebuehr: 10,
    verbrauchGeschaetztKwh: null,
    monatlicherAbschlag: 50,
    abschlagManuell: true,
    preiseAbweichend: false,
    ...extra,
  };
}

function quelle(extra: Partial<AbrechnungsQuelle> = {}): AbrechnungsQuelle {
  return {
    jahr: 2026,
    laufAutarkieProzent: null,
    zaehler: [
      { id: "z1", bezeichnung: "Whg 1", zaehlernummerD4d: "1EBZ0000001001", zaehlernummerAlt: null, mieterstrom: true },
      { id: "pv", bezeichnung: "PV-Erzeugung", zaehlernummerD4d: "1EBZ0000009999", zaehlernummerAlt: null, mieterstrom: false },
    ],
    vertraege: [vertrag("v1", "z1")],
    belegungen: [{ id: "b-v1", vorname: "Lea", nachname: "Beispiel" }],
    staende: [
      { zaehlerId: "z1", datum: "2025-12-31", stand: 1000 },
      { zaehlerId: "z1", datum: "2027-01-08", stand: 3400 },
    ],
    eingaben: [],
    ...extra,
  };
}

describe("positions of a year", () => {
  test("takes readings within the tolerance around the period and defaults a Mischpreis to 100 % Autarkie", () => {
    const [p] = baueAbrechnungspositionen(quelle());
    assert.deepEqual(p.probleme, []);
    assert.deepEqual([p.anfangsstand?.datum, p.endstand?.datum], ["2025-12-31", "2027-01-08"]);
    assert.equal(p.autarkieProzent, 100);
    assert.equal(p.ergebnis?.verbrauchKwh, 2400);
    assert.equal(p.mieterName, "Lea Beispiel");
  });

  test("a tenant change splits the year at the shared reading", () => {
    const positionen = baueAbrechnungspositionen(
      quelle({
        vertraege: [vertrag("v1", "z1", { bis: "2026-06-30" }), vertrag("v2", "z1", { von: "2026-07-01", belegungId: null })],
        staende: [
          { zaehlerId: "z1", datum: "2026-01-01", stand: 0 },
          { zaehlerId: "z1", datum: "2026-07-01", stand: 1200 },
          { zaehlerId: "z1", datum: "2026-12-31", stand: 2000 },
        ],
      }),
    );
    assert.deepEqual(
      positionen.map((p) => [p.von, p.bis, p.ergebnis?.verbrauchKwh, p.abschlaegeAnzahl, p.mieterName]),
      [
        ["2026-01-01", "2026-06-30", 1200, 6, "Lea Beispiel"],
        ["2026-07-01", "2026-12-31", 800, 6, null],
      ],
    );
  });

  test("counts each kWh once when no reading lies on the change day", () => {
    const positionen = baueAbrechnungspositionen(
      quelle({
        vertraege: [vertrag("v1", "z1", { bis: "2026-06-15" }), vertrag("v2", "z1", { von: "2026-06-16", belegungId: null })],
        staende: [
          { zaehlerId: "z1", datum: "2025-12-31", stand: 0 },
          { zaehlerId: "z1", datum: "2026-06-10", stand: 500 },
          { zaehlerId: "z1", datum: "2026-06-20", stand: 600 },
          { zaehlerId: "z1", datum: "2026-12-31", stand: 1000 },
        ],
      }),
    );
    assert.deepEqual(
      positionen.map((p) => [p.anfangsstand?.stand, p.endstand?.stand, p.ergebnis?.verbrauchKwh]),
      [
        [0, 600, 600],
        [600, 1000, 400],
      ],
    );
  });

  test("starts the year at the reading the year before ended on", () => {
    const [p] = baueAbrechnungspositionen(
      quelle({
        staende: [
          { zaehlerId: "z1", datum: "2025-12-20", stand: 900 },
          { zaehlerId: "z1", datum: "2026-01-05", stand: 1000 },
          { zaehlerId: "z1", datum: "2026-12-31", stand: 3000 },
        ],
      }),
    );
    assert.equal(p.anfangsstand?.datum, "2026-01-05");
    assert.equal(p.ergebnis?.verbrauchKwh, 2000);
  });

  test("keeps a signed contract without a start date and flags it", () => {
    const [p] = baueAbrechnungspositionen(quelle({ vertraege: [vertrag("v1", "z1", { von: null })] }));
    assert.deepEqual([p.von, p.vertragVon, p.probleme], ["2026-01-01", null, ["vertragsbeginn_fehlt"]]);
    assert.equal(p.ergebnis?.verbrauchKwh, 2400);
  });

  test("names what is missing and leaves the result out", () => {
    const [p] = baueAbrechnungspositionen(
      quelle({
        vertraege: [vertrag("v1", "z1", { status: "wartet_auf_unterschrift", reststrompreis: 0.33, monatlicherAbschlag: null })],
        staende: [{ zaehlerId: "z1", datum: "2025-11-01", stand: 5 }],
      }),
    );
    assert.deepEqual(p.probleme, ["nicht_unterschrieben", "abschlag_fehlt", "anfangsstand_fehlt", "endstand_fehlt", "autarkie_fehlt"]);
    assert.equal(p.ergebnis, null);
  });

  test("overrides per Zähler win over the year's default", () => {
    const [p] = baueAbrechnungspositionen(
      quelle({ laufAutarkieProzent: 40, eingaben: [{ zaehlerId: "z1", autarkieProzent: 25, abschlaegeAnzahl: 11 }] }),
    );
    assert.deepEqual([p.autarkieProzent, p.autarkieUeberschrieben, p.abschlaegeAnzahl, p.abschlaegeUeberschrieben], [25, true, 11, true]);
  });

  test("leaves out meters outside Mieterstrom and contracts outside the year", () => {
    const positionen = baueAbrechnungspositionen(
      quelle({ vertraege: [vertrag("v1", "z1", { von: "2027-01-01" }), vertrag("vpv", "pv"), vertrag("v0", "z1", { von: null, status: "wartet_auf_unterschrift" })] }),
    );
    assert.deepEqual(positionen, []);
  });
});

/* ---------------- routes ---------------- */

let pool: pg.Pool;
let server: Server;
let base: string;
let dropDatabase: () => Promise<void>;
let admin: string;
let mueller: string;
let projektId: string;
let seededProjektId: string;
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

const JAHR = () => `/admin/projekte/${projektId}/abrechnung/2025`;

/** A signed contract like the sheet's row, on a fresh meter of Müller's Projekt. Returns the meter's D4D number. */
async function sheetVertrag(): Promise<{ zaehlerId: string; nummer: string }> {
  const nummer = `1EBZ09999${String(70000 + ++counter)}`;
  const z = await call("POST", `/projekte/${projektId}/zaehler`, admin, { bezeichnung: `Whg Abrechnung ${counter}`, zaehlernummerD4d: nummer });
  assert.equal(z.status, 201, JSON.stringify(z.body));
  const b = await call("POST", `/projekte/${projektId}/zaehler/${z.body.id}/belegungen`, admin, {
    vorname: "Lena",
    nachname: "Beispiel",
    email: "",
    rechnungsadresse: "",
    von: "2025-08-08",
  });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  const v = await call("POST", `/projekte/${projektId}/stromvertraege`, admin, {
    zaehlerId: z.body.id,
    belegungId: b.body.id,
    status: "unterschrieben",
    von: "2025-08-08",
    preiseAbweichend: true,
    pvArbeitspreis: 0.29,
    reststrompreis: 0.29,
    grundgebuehr: 12.5,
    monatlicherAbschlag: 60,
    abschlagManuell: true,
  });
  assert.equal(v.status, 201, JSON.stringify(v.body));
  return { zaehlerId: z.body.id, nummer };
}

before(async () => {
  const isolated = await createIsolatedDatabase(`abrechnung_${process.pid}`);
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
  // A fresh, empty building of Müller's, so only this file's contracts are billed; the seeded one is "another Projekt".
  [{ id: seededProjektId }] = (await call("GET", "/projekte", mueller)).body;
  const { kundeId } = (await call("GET", `/projekte/${seededProjektId}`, admin)).body;
  const neu = await call("POST", `/admin/kunden/${kundeId}/projekte`, admin, { projektname: "Testhaus Beispiel" });
  assert.equal(neu.status, 201, JSON.stringify(neu.body));
  projektId = neu.body.id;
});

after(async () => {
  server.close();
  await pool.end();
  await dropDatabase();
});

describe("billing run", () => {
  test("from missing readings over the CSV import to written invoices and a correction", async () => {
    const { zaehlerId, nummer } = await sheetVertrag();
    const position = (detail: { positionen: { zaehlerId: string; probleme: string[]; ergebnis: { kostenGesamt: number } | null }[] }) =>
      detail.positionen.find((p) => p.zaehlerId === zaehlerId);

    const leer = await call("GET", JAHR(), admin);
    assert.equal(leer.status, 200);
    assert.deepEqual(position(leer.body)?.probleme, ["anfangsstand_fehlt", "endstand_fehlt"]);

    const imp = await call("POST", `/admin/projekte/${projektId}/zaehlerstaende/import`, admin, {
      zeilen: [
        { zaehlernummer: nummer.toLowerCase().replace("ebz", "ebz "), datum: "2025-08-08", stand: 0 },
        { zaehlernummer: nummer, datum: "2026-01-02", stand: 408.75 },
        { zaehlernummer: "GIBT ES NICHT", datum: "2025-12-31", stand: 1 },
      ],
    });
    assert.deepEqual(imp.body, { gespeichert: 2, nichtGefunden: ["GIBT ES NICHT"] });

    const bereit = (await call("GET", JAHR(), admin)).body;
    assert.deepEqual(position(bereit)?.probleme, []);
    assert.equal(position(bereit)?.ergebnis?.kostenGesamt, 178.22);

    assert.equal((await call("PATCH", JAHR(), admin, { status: "verschickt" })).body.error, "abrechnung_nicht_erstellt");
    const erstellt = await call("POST", `${JAHR()}/erstellen`, admin);
    assert.equal(erstellt.status, 201, JSON.stringify(erstellt.body));
    assert.equal(erstellt.body.status, "erstellt");
    assert.match(erstellt.body.erstellt[0].abrechnungsnummer, /^AR-2025-TES-\d{4}-001$/);

    const gesperrt = await call("PUT", `${JAHR()}/zaehler/${zaehlerId}`, admin, { autarkieProzent: 50, abschlaegeAnzahl: null });
    assert.equal(gesperrt.body.error, "abrechnung_erstellt");
    assert.equal((await call("PATCH", JAHR(), admin, { status: "offen" })).body.error, "abrechnung_erstellt");
    assert.deepEqual((await call("GET", `/projekte/${projektId}/abrechnungen`, mueller)).body, [], "the landlord sees nothing before it is sent");
    assert.equal((await call("POST", `${JAHR()}/erstellen`, admin)).body.error, "abrechnung_erstellt");

    assert.equal((await call("PATCH", JAHR(), admin, { status: "in_bearbeitung" })).status, 200);
    const korrektur = await call("POST", `${JAHR()}/erstellen`, admin);
    assert.match(korrektur.body.erstellt.at(-1).abrechnungsnummer, /-002$/);
    assert.equal((await call("PATCH", JAHR(), admin, { status: "verschickt" })).status, 200);
    const kunde = (await call("GET", `/projekte/${projektId}/abrechnungen`, mueller)).body;
    assert.deepEqual(kunde.map((a: { abrechnungsnummer: string }) => a.abrechnungsnummer.slice(-3)), ["002"], "only the newest number of a corrected invoice");
    assert.equal("kostenGesamt" in kunde[0], false, "the run's cost lines stay internal");
    assert.equal((await call("GET", `/projekte/${projektId}/abrechnungen`, admin)).body.length, 2);
    const vertragId = korrektur.body.positionen.find((p: { zaehlerId: string }) => p.zaehlerId === zaehlerId).vertragId;
    assert.equal((await call("DELETE", `/projekte/${projektId}/stromvertraege/${vertragId}`, admin)).body.error, "in_use", "a billed contract stays");

    const uebersicht = await call("GET", "/admin/abrechnung?jahr=2025", admin);
    assert.equal(uebersicht.body.find((z: { projektId: string }) => z.projektId === projektId)?.status, "verschickt");
  });

  test("an import through another Projekt does not reach this Projekt's meters", async () => {
    const { nummer } = await sheetVertrag();
    const imp = await call("POST", `/admin/projekte/${seededProjektId}/zaehlerstaende/import`, admin, { zeilen: [{ zaehlernummer: nummer, datum: "2025-11-01", stand: 5 }] });
    assert.deepEqual(imp.body, { gespeichert: 0, nichtGefunden: [nummer] });
  });

  test("a contract without invoices can be deleted from the sheet, its tenant stays", async () => {
    const { zaehlerId } = await sheetVertrag();
    const vorher = (await call("GET", JAHR(), admin)).body.positionen.find((p: { zaehlerId: string }) => p.zaehlerId === zaehlerId);
    assert.equal(vorher.mieterVorname, "Lena");
    assert.equal((await call("DELETE", `/projekte/${projektId}/stromvertraege/${vorher.vertragId}`, admin)).status, 204);
    const nachher = (await call("GET", JAHR(), admin)).body;
    assert.equal(nachher.positionen.some((p: { zaehlerId: string }) => p.zaehlerId === zaehlerId), false);
    const belegungen = (await call("GET", `/projekte/${projektId}/belegungen`, admin)).body;
    assert.equal(belegungen.some((b: { zaehlerId: string }) => b.zaehlerId === zaehlerId), true);
    assert.equal(typeof nachher.kundeId, "string");
  });

  test("an erstellen body with fields is refused", async () => {
    assert.equal((await call("POST", `${JAHR()}/erstellen`, admin, { force: true })).status, 400);
  });

  test("a reading of another Projekt cannot be deleted through this one", async () => {
    const { zaehlerId } = await sheetVertrag();
    const stand = await call("POST", `/admin/projekte/${projektId}/zaehlerstaende`, admin, { zaehlerId, datum: "2025-09-01", stand: 10 });
    assert.equal(stand.status, 201);
    assert.equal((await call("DELETE", `/admin/projekte/${seededProjektId}/zaehlerstaende/${stand.body.id}`, admin)).status, 404);
    assert.equal((await call("DELETE", `/admin/projekte/${projektId}/zaehlerstaende/${stand.body.id}`, admin)).status, 204);
  });

  test("a second reading on the same day replaces the first, and a Zähler of another Projekt is not found", async () => {
    const { zaehlerId } = await sheetVertrag();
    await call("POST", `/admin/projekte/${projektId}/zaehlerstaende`, admin, { zaehlerId, datum: "2025-10-01", stand: 10 });
    await call("POST", `/admin/projekte/${projektId}/zaehlerstaende`, admin, { zaehlerId, datum: "2025-10-01", stand: 12 });
    const staende = (await call("GET", JAHR(), admin)).body.zaehlerstaende.filter((s: { zaehlerId: string; datum: string }) => s.zaehlerId === zaehlerId && s.datum === "2025-10-01");
    assert.deepEqual(staende.map((s: { stand: number }) => s.stand), [12]);
    const res = await call("PUT", `/admin/projekte/${seededProjektId}/abrechnung/2025/zaehler/${zaehlerId}`, admin, { autarkieProzent: 10, abschlaegeAnzahl: null });
    assert.equal(res.status, 404);
  });
});

describe("meter numbers in an import", () => {
  test("match D4D and old numbers ignoring spaces and case, and drop a number two meters share", () => {
    const map = zaehlerNachNummer([
      { id: "a", nummern: ["1EBZ 0000 0001", "ALT-7"] },
      { id: "b", nummern: ["1ebz00000002", "alt-7"] },
    ]);
    assert.equal(map.get("1EBZ00000001"), "a");
    assert.equal(map.get("1EBZ00000002"), "b");
    assert.equal(map.has("ALT-7"), false);
  });
});
