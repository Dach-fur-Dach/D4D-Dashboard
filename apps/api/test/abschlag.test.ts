import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { abschlagSpanne, berechneAbschlag, ONBOARDING_STEPS, stepState, type AbschlagEingaben, type OnboardingStand } from "@d4d/shared";

const eingaben: AbschlagEingaben = { verbrauchKwh: 1800, pvArbeitspreis: 0.27, reststrompreis: 0.31, grundgebuehr: 10, pvAnteil: 0.6 };

describe("berechneAbschlag", () => {
  test("Grundgebühr plus the monthly share of the yearly cost at the mixed price, rounded up to whole euros", () => {
    // 10 + 1800 × (0.6 × 0.27 + 0.4 × 0.31) / 12 = 10 + 42.90 = 52.90
    assert.equal(berechneAbschlag(eingaben), 53);
  });

  test("an exact euro amount stays as it is, despite floating point noise", () => {
    // 2400 × (0.5 × 0.25 + 0.5 × 0.35) / 12 = 60.00000000000001 in floating point
    assert.equal(berechneAbschlag({ verbrauchKwh: 2400, pvArbeitspreis: 0.25, reststrompreis: 0.35, grundgebuehr: 0, pvAnteil: 0.5 }), 60);
  });

  test("one cent above a whole euro rounds up", () => {
    assert.equal(berechneAbschlag({ ...eingaben, verbrauchKwh: 0, grundgebuehr: 10.01 }), 11);
  });

  test("the PV share decides between the two prices", () => {
    assert.equal(berechneAbschlag({ ...eingaben, grundgebuehr: 0, pvAnteil: 1 }), Math.ceil((1800 * 0.27) / 12));
    assert.equal(berechneAbschlag({ ...eingaben, grundgebuehr: 0, pvAnteil: 0 }), Math.ceil((1800 * 0.31) / 12));
  });

  test("no consumption leaves the Grundgebühr", () => {
    assert.equal(berechneAbschlag({ ...eingaben, verbrauchKwh: 0 }), 10);
  });

  test("rejects negative, non-finite and out-of-range inputs", () => {
    assert.throws(() => berechneAbschlag({ ...eingaben, verbrauchKwh: -1 }), RangeError);
    assert.throws(() => berechneAbschlag({ ...eingaben, pvArbeitspreis: Number.NaN }), RangeError);
    assert.throws(() => berechneAbschlag({ ...eingaben, grundgebuehr: Number.POSITIVE_INFINITY }), RangeError);
    assert.throws(() => berechneAbschlag({ ...eingaben, pvAnteil: 1.1 }), RangeError);
  });
});

describe("abschlagSpanne", () => {
  test("sums and spans the running contracts that have an Abschlag", () => {
    const spanne = abschlagSpanne([
      { bis: null, monatlicherAbschlag: 58.5 },
      { bis: null, monatlicherAbschlag: 64 },
      { bis: null, monatlicherAbschlag: null },
      { bis: "2026-01-31", monatlicherAbschlag: 99 },
    ]);
    assert.deepEqual(spanne, { anzahl: 2, summe: 122.5, min: 58.5, max: 64 });
  });

  test("no contracts give an empty range", () => {
    assert.deepEqual(abschlagSpanne([]), { anzahl: 0, summe: 0, min: null, max: null });
  });
});

describe("stepState", () => {
  const adresse = { strasse: "Musterstraße", hausnummer: "1", plz: "80331", ort: "München" };
  const fertig: OnboardingStand = {
    basisdaten: {
      objektadresse: adresse,
      kontakt: { vorname: "Anna", nachname: "Muster", email: "anna@example.test", telefon: "+49 89 000000" },
      rechnungsadresse: adresse,
    },
    steuer: { umsatzsteuerpflichtig: false, ustId: "" },
    zaehler: [
      { id: "z1", mieterstrom: true },
      { id: "z2", mieterstrom: true },
      { id: "pv", mieterstrom: false },
    ],
    vertraege: [
      { zaehlerId: "z1", status: "unterschrieben", bis: null },
      { zaehlerId: "z2", status: "unterschrieben", bis: null },
    ],
    installationStatus: "abgeschlossen",
    portalFreigeschaltet: true,
  };
  const leer: OnboardingStand = {
    ...fertig,
    basisdaten: { ...fertig.basisdaten, kontakt: { ...fertig.basisdaten.kontakt, telefon: "" } },
    zaehler: [],
    vertraege: [],
    installationStatus: null,
    portalFreigeschaltet: false,
  };

  test("the five steps carry the agreed labels, in order", () => {
    assert.deepEqual(ONBOARDING_STEPS.map((s) => s.label), [
      "Basisdaten eingeben",
      "Zähler erfassen",
      "Mieterstromverträge aufsetzen",
      "Installation durchführen",
      "Kundenportal & Abrechnung",
    ]);
  });

  test("a finished onboarding has every step done", () => {
    assert.deepEqual(Object.values(stepState(fertig)), ["erledigt", "erledigt", "erledigt", "erledigt", "erledigt"]);
  });

  test("a fresh onboarding has every step open", () => {
    assert.deepEqual(Object.values(stepState(leer)), ["offen", "offen", "offen", "offen", "offen"]);
  });

  test("Basisdaten need a valid USt-ID when the landlord is liable for VAT", () => {
    assert.equal(stepState({ ...fertig, steuer: { umsatzsteuerpflichtig: true, ustId: "" } }).basisdaten, "offen");
    assert.equal(stepState({ ...fertig, steuer: { umsatzsteuerpflichtig: true, ustId: "DE123456789" } }).basisdaten, "erledigt");
  });

  test("Basisdaten stay open until the VAT question is answered", () => {
    assert.equal(stepState({ ...fertig, steuer: { umsatzsteuerpflichtig: null, ustId: "" } }).basisdaten, "offen");
  });

  test("Zähler are done with one Mieterstrom meter; a PV meter alone does not count", () => {
    assert.equal(stepState({ ...fertig, zaehler: [{ id: "pv", mieterstrom: false }] }).zaehler, "offen");
  });

  test("contracts are done only when every Mieterstrom meter has a running signed contract", () => {
    const vertraege = (status: "wartet_auf_unterschrift" | "unterschrieben", bis: string | null) => [
      { zaehlerId: "z1", status: "unterschrieben" as const, bis: null },
      { zaehlerId: "z2", status, bis },
    ];
    assert.equal(stepState({ ...fertig, vertraege: vertraege("wartet_auf_unterschrift", null) }).vertraege, "offen");
    assert.equal(stepState({ ...fertig, vertraege: vertraege("unterschrieben", "2026-01-31") }).vertraege, "offen");
    assert.equal(stepState({ ...fertig, vertraege: vertraege("unterschrieben", null) }).vertraege, "erledigt");
  });

  test("the installation is done only once D4D marks it abgeschlossen", () => {
    assert.equal(stepState({ ...fertig, installationStatus: "pruefung" }).installation, "offen");
  });

  test("the portal step stays open while an earlier step is open, even with the portal unlocked", () => {
    assert.equal(stepState({ ...fertig, installationStatus: "pruefung" }).portal, "offen");
    assert.equal(stepState({ ...fertig, zaehler: [] }).portal, "offen");
    assert.equal(stepState({ ...fertig, portalFreigeschaltet: false }).portal, "offen");
  });
});
