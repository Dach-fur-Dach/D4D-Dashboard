import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { abrechnungsbereitschaftSchema, BEREITSCHAFT_CHECKS, type BereitschaftCheckKey } from "@d4d/shared";
import {
  CHECKS,
  checkAbrechnungsbereitschaft,
  checkEach,
  monthsBefore,
  type AbrechnungFacts,
  type BelegungFacts,
  type BereitschaftInput,
  type VertragFacts,
  type ZaehlerFacts,
} from "../src/services/abrechnungsbereitschaft";

/* Pure unit tests: no database, the check only reads the rows it is given. */

const HEUTE = "2026-11-26";

/** A running tenant contract on meter `zaehlerId`, with the Belegung `b<id>`. */
function vertrag(id: string, zaehlerId: string, extra: Partial<VertragFacts> = {}): VertragFacts {
  return {
    id,
    zaehlerId,
    belegungId: `b${id}`,
    von: "2026-01-01",
    bis: null,
    grundgebuehr: 9.5,
    pvArbeitspreis: 0.27,
    reststrompreis: 0.32,
    monatlicherAbschlag: 58,
    ...extra,
  };
}

function tenant(id: string, zaehlerId: string, extra: Partial<BelegungFacts> = {}): BelegungFacts {
  return { id, zaehlerId, vorname: "Lea", nachname: "Beispiel", rechnungsadresse: "Beispielweg 1, 10115 Berlin", anonymisiertAt: null, ...extra };
}

function meter(id: string, extra: Partial<ZaehlerFacts> = {}): ZaehlerFacts {
  return {
    id,
    projektId: "p1",
    wohnungId: null,
    art: "unterzaehler",
    mieterstrom: true,
    zaehlernummerAlt: null,
    zaehlernummerD4d: `1D4D${id}`,
    melo: null,
    malo: "50000000001",
    ...extra,
  };
}

/** A Projekt that passes every check. Each test changes one thing. */
function ready(): BereitschaftInput {
  return {
    projekt: {
      id: "p1",
      kundeId: "k1",
      vertragsstatus: "kundenportal",
      grundgebuehrDefault: 9.5,
      pvArbeitspreisDefault: 0.27,
      reststrompreisDefault: 0.32,
      reststromAnbieter: "Beispiel Energie",
      reststromTarif: "Grün 24",
      netzbetreiber: "Beispiel Netz",
      messstellenbetreiber: "wmsb",
      startdatum: "2026-01-01",
      unterschriftAuftrag: true,
    },
    kunde: { id: "k1", umsatzsteuerpflichtig: false, ustId: null },
    wohnungen: [
      { id: "w1", projektId: "p1", bezeichnung: "EG" },
      { id: "w2", projektId: "p1", bezeichnung: "1. OG" },
    ],
    zaehler: [meter("0001", { wohnungId: "w1" }), meter("0002", { wohnungId: "w2" }), meter("0100", { art: "summenzaehler", mieterstrom: false })],
    vertraege: [vertrag("v1", "0001"), vertrag("v2", "0002")],
    belegungen: [tenant("bv1", "0001"), tenant("bv2", "0002")],
    abrechnungen: [],
    heute: HEUTE,
  };
}

function checkOf(input: BereitschaftInput, key: BereitschaftCheckKey) {
  const check = checkAbrechnungsbereitschaft(input).checks.find((c) => c.key === key);
  assert.ok(check, `no check ${key}`);
  return check;
}

describe("Abrechnungsbereitschaft check", () => {
  test("a complete Projekt is bereit, every check ok, in the shared shape", () => {
    const result = checkAbrechnungsbereitschaft(ready());
    assert.deepEqual(
      result.checks.filter((c) => c.status !== "ok").map((c) => `${c.key}: ${c.detail}`),
      [],
    );
    assert.deepEqual([result.status, result.offeneBlocker, result.warnungen], ["bereit", 0, 0]);
    assert.equal(result.checks.length, Object.keys(BEREITSCHAFT_CHECKS).length);
    abrechnungsbereitschaftSchema.parse(result);
  });

  test("labels, blockers and sections match the shared definitions", () => {
    assert.deepEqual(CHECKS, BEREITSCHAFT_CHECKS);
  });

  test("Vertragsstatus before Kundenportal or unset is an open blocker", () => {
    const input = ready();
    input.projekt.vertragsstatus = "installation";
    assert.equal(checkOf(input, "vertragsstatus").status, "offen");
    input.projekt.vertragsstatus = null;
    assert.equal(checkOf(input, "vertragsstatus").status, "offen");
    input.projekt.vertragsstatus = "jahresabrechnung";
    assert.equal(checkOf(input, "vertragsstatus").status, "ok");
  });

  test("a missing standard condition is an open blocker, even when every contract has its own price", () => {
    const input = ready();
    input.projekt.grundgebuehrDefault = null;
    const preise = checkOf(input, "preise");
    assert.equal(preise.status, "offen");
    assert.equal(preise.detail, "Fehlt: Grundgebühr.");
  });

  test("every Mieterstrom meter needs a running contract with an Abschlag, owner meters included", () => {
    const input = ready();
    input.vertraege[1] = vertrag("v2", "0002", { monatlicherAbschlag: null });
    assert.equal(checkOf(input, "preise").detail, "1 von 2 Mieterstrom-Zählern ohne laufenden Stromvertrag mit Abschlag.");

    const owner = ready();
    owner.zaehler.push(meter("0200", { art: "allgemeinstrom" }));
    assert.equal(checkOf(owner, "preise").status, "offen");
    owner.vertraege.push(vertrag("v3", "0200", { belegungId: null, monatlicherAbschlag: 41 }));
    assert.equal(checkOf(owner, "preise").status, "ok");

    const ended = ready();
    ended.vertraege[0] = vertrag("v1", "0001", { bis: "2026-10-31" });
    assert.equal(checkOf(ended, "preise").status, "offen");
  });

  test("meters outside Mieterstrom need no contract, and a Projekt without Mieterstrom meters is not ready", () => {
    const input = ready();
    input.zaehler.push(meter("0300", { art: "pv_erzeugung", mieterstrom: false }));
    assert.equal(checkOf(input, "preise").status, "ok");
    input.zaehler = input.zaehler.map((z) => ({ ...z, mieterstrom: false }));
    assert.equal(checkOf(input, "preise").detail, "Keine Mieterstrom-Zähler angelegt.");
  });

  test("Reststrom, Netzbetreiber and the signed Auftrag are blockers", () => {
    const input = ready();
    input.projekt.reststromTarif = " ";
    input.projekt.messstellenbetreiber = null;
    input.projekt.unterschriftAuftrag = false;
    assert.equal(checkOf(input, "reststrom").status, "offen");
    assert.equal(checkOf(input, "netz").detail, "Fehlt: Messstellenbetreiber.");
    assert.equal(checkOf(input, "unterschrift").status, "offen");
  });

  test("a missing Summenzähler is an open blocker", () => {
    const input = ready();
    input.zaehler = input.zaehler.filter((z) => z.art !== "summenzaehler");
    const result = checkAbrechnungsbereitschaft(input);
    assert.equal(checkOf(input, "summenzaehler").status, "offen");
    assert.deepEqual([result.status, result.offeneBlocker], ["offen", 1]);
  });

  test("a Wohnung without a numbered Zähler is counted", () => {
    const input = ready();
    input.zaehler = input.zaehler.map((z) => (z.wohnungId === "w2" ? { ...z, zaehlernummerD4d: null, zaehlernummerAlt: null } : z));
    assert.equal(checkOf(input, "wohnungZaehler").detail, "1 von 2 Wohneinheiten ohne Zähler mit Zählernummer.");
  });

  test("a Projekt without Wohnungen is not ready", () => {
    const input = ready();
    input.wohnungen = [];
    assert.equal(checkOf(input, "wohnungZaehler").status, "offen");
    assert.equal(checkOf(input, "wohnungVertrag").status, "offen");
  });

  test("a Wohnung needs a running, not anonymised contract with name and Rechnungsadresse", () => {
    const ended = ready();
    ended.vertraege[1] = vertrag("v2", "0002", { bis: "2026-10-31" });
    assert.equal(checkOf(ended, "wohnungVertrag").status, "offen");

    const endsLater = ready();
    endsLater.vertraege[1] = vertrag("v2", "0002", { bis: "2026-12-31" });
    assert.equal(checkOf(endsLater, "wohnungVertrag").status, "ok");

    const noAddress = ready();
    noAddress.belegungen[0] = tenant("bv1", "0001", { rechnungsadresse: null });
    assert.equal(checkOf(noAddress, "wohnungVertrag").detail, "1 von 2 Wohneinheiten ohne laufenden Stromvertrag mit Name und Rechnungsadresse.");

    const anonymised = ready();
    anonymised.belegungen[0] = tenant("bv1", "0001", { anonymisiertAt: new Date("2026-11-01T00:00:00Z") });
    assert.equal(checkOf(anonymised, "wohnungVertrag").status, "offen");

    const owner = ready();
    owner.vertraege[0] = vertrag("v1", "0001", { belegungId: null });
    assert.equal(checkOf(owner, "wohnungVertrag").status, "offen");
  });

  test("duplicate Wohnungen are found trimmed and case-insensitive, and listed", () => {
    const input = ready();
    input.wohnungen.push({ id: "w3", projektId: "p1", bezeichnung: " eg " }, { id: "w4", projektId: "p1", bezeichnung: "DG" });
    const check = checkOf(input, "doppelteWohnungen");
    assert.equal(check.status, "offen");
    assert.equal(check.detail, "Mehrfach vorhanden: EG.");
  });

  test("a Zähler with neither MeLo nor MaLo is a warning, not a blocker", () => {
    const input = ready();
    input.zaehler[0] = { ...input.zaehler[0], malo: null };
    const result = checkAbrechnungsbereitschaft(input);
    assert.equal(checkOf(input, "meloMalo").status, "warnung");
    assert.deepEqual([result.status, result.warnungen], ["bereit", 1]);
  });

  test("a running contract older than 13 months without an Abrechnung is a gap", () => {
    const input = ready();
    input.vertraege[0] = vertrag("v1", "0001", { von: "2025-10-25" });
    assert.equal(checkOf(input, "abrechnungsluecken").status, "warnung");
    input.vertraege[0] = vertrag("v1", "0001", { von: "2025-10-26" });
    assert.equal(checkOf(input, "abrechnungsluecken").status, "ok");
  });

  test("consecutive Abrechnungen more than one day apart are a gap, back to back is not", () => {
    const period = (von: string, bis: string): AbrechnungFacts => ({ stromvertragId: "v1", zeitraumVon: von, zeitraumBis: bis });
    const input = ready();
    input.vertraege[0] = vertrag("v1", "0001", { von: "2023-01-01" });
    input.abrechnungen = [period("2024-01-01", "2024-12-31"), period("2023-01-01", "2023-12-31")];
    assert.equal(checkOf(input, "abrechnungsluecken").status, "ok");
    input.abrechnungen.push(period("2025-02-01", "2025-12-31"));
    const check = checkOf(input, "abrechnungsluecken");
    assert.equal(check.status, "warnung");
    assert.equal(check.detail, "1 Lücke zwischen Abrechnungszeiträumen.");
  });

  test("incomplete Steuerliche Angaben are a warning only", () => {
    const input = ready();
    input.kunde = { id: "k1", umsatzsteuerpflichtig: null, ustId: null };
    assert.equal(checkOf(input, "steuer").status, "warnung");
    assert.equal(checkAbrechnungsbereitschaft(input).status, "bereit");
  });

  test("checkEach assigns rows of several Projekte to the right one", () => {
    const a = ready();
    const b = ready();
    b.projekt = { ...b.projekt, id: "p2" };
    b.wohnungen = [{ id: "w9", projektId: "p2", bezeichnung: "EG" }];
    b.zaehler = [];
    b.vertraege = [];
    const results = checkEach(
      {
        projekte: [a.projekt, b.projekt],
        kunden: [a.kunde!],
        wohnungen: [...a.wohnungen, ...b.wohnungen],
        zaehler: a.zaehler,
        vertraege: a.vertraege,
        belegungen: a.belegungen,
        abrechnungen: [],
      },
      HEUTE,
    );
    assert.equal(results.get("p1")?.status, "bereit");
    assert.equal(results.get("p2")?.status, "offen");
    assert.equal(results.get("p2")?.checks.find((c) => c.key === "summenzaehler")?.status, "offen");
  });

  test("monthsBefore clamps to the end of a shorter month", () => {
    assert.equal(monthsBefore("2026-11-26", 13), "2025-10-26");
    assert.equal(monthsBefore("2026-03-31", 13), "2025-02-28");
    assert.equal(monthsBefore("2025-03-31", 13), "2024-02-29");
  });
});
