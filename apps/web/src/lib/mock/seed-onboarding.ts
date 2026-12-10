import {
  berechneAbschlag,
  type Belegung,
  type Installation,
  type Stromvertrag,
  type StromvertragStatus,
  type Zaehlerstand,
  type ZaehlerArtKey,
  type ZaehlerBauart,
  type WohnungDaten,
  type ZaehlerDaten,
} from "@d4d/shared";

/**
 * DEMO DATA ONLY, fictional people. The onboarding model for two buildings:
 * p-1 is the example building of the brief (Anna Muster, still in the contract step): 8 flats with one tenant each,
 * Allgemeinstrom and Wärmepumpe with the owner as counterparty, every contract status, prices differing on one contract,
 * one hand-typed Abschlag, a flat without a contract yet, and a tenant change in Whg 3 with its history.
 * p-2 (Bernd Beispiel, portal live) has finished the onboarding.
 */

/** The eight current tenants of p-1. The older section view of p-1 lists the same people. */
export const BEISPIEL_MIETER = [
  { wohnung: "Whg 1", vorname: "Clara", nachname: "Hoffmann", nummerAlt: "1EMH0012341", verbrauch: 1800, status: "unterschrieben" },
  { wohnung: "Whg 2", vorname: "David", nachname: "Krämer", nummerAlt: "1EMH0012342", verbrauch: 2400, status: "unterschrieben" },
  { wohnung: "Whg 3", vorname: "Paul", nachname: "Neumann", nummerAlt: "1EMH0012343", verbrauch: 2100, status: "nicht_erstellt" },
  { wohnung: "Whg 4", vorname: "Felix", nachname: "Braun", nummerAlt: "1EMH0012344", verbrauch: 1500, status: "wartet_auf_unterschrift" },
  { wohnung: "Whg 5", vorname: "Greta", nachname: "Lange", nummerAlt: "1EMH0012345", verbrauch: 2900, status: "wartet_auf_unterschrift" },
  { wohnung: "Whg 6", vorname: "Hannah", nachname: "Vogel", nummerAlt: "1EMH0012346", verbrauch: 1200, status: "nicht_erstellt" },
  { wohnung: "Whg 7", vorname: "Ida", nachname: "Schuster", nummerAlt: "1EMH0012347", verbrauch: 2600, status: "unterschrieben" },
  { wohnung: "Whg 8", vorname: "Jakob", nachname: "Wolf", nummerAlt: "1EMH0012348", verbrauch: null, status: null },
] as const satisfies readonly {
  wohnung: string;
  vorname: string;
  nachname: string;
  nummerAlt: string;
  verbrauch: number | null;
  status: StromvertragStatus | null;
}[];

/** Standard conditions D4D set from the Wirtschaftlichkeitsrechnung, in EUR. They match `preise` of p-1 and p-2 (ct/kWh). */
const KONDITIONEN = { pvArbeitspreis: 0.27, reststrompreis: 0.31, grundgebuehr: 10 };
const PV_ANTEIL = { "p-1": 0.6, "p-2": 0.55 } as const;

/** A Projekt whose landlord has not reached onboarding step 4 yet. */
export const NO_INSTALLATION: Installation = { termin: null, todos: [], gemeldetAt: null, status: null, sendungsnummer: null };

function meter(projektId: string, n: string, bezeichnung: string, extra: Partial<ZaehlerDaten> = {}): ZaehlerDaten {
  return {
    id: `z-${projektId}-${n}`,
    projektId,
    bezeichnung,
    bauart: "ehz" satisfies ZaehlerBauart,
    zaehlernummerAlt: null,
    zaehlernummerD4d: null,
    mieterstrom: true,
    art: null,
    wohnungId: null,
    einbaudatum: null,
    lageZaehlerschrank: null,
    melo: null,
    malo: null,
    ...extra,
  };
}

/** A Wohnung's own meter, linked to a Wohnung named like the meter. */
const wohnungMeter = (projektId: string, n: string, bezeichnung: string, extra: Partial<ZaehlerDaten> = {}) =>
  meter(projektId, n, bezeichnung, { art: "unterzaehler", wohnungId: `w-${projektId}-${n}`, ...extra });

function tenancy(id: string, zaehlerId: string, vorname: string, nachname: string, von: string, bis: string | null = null): Belegung {
  return { id, zaehlerId, vorname, nachname, email: null, rechnungsadresse: null, von, bis, anonymisiert: false };
}

/** A contract with the standard conditions copied and the Abschlag from the formula, as the API creates it. */
function vertrag(
  id: string,
  z: ZaehlerDaten,
  belegungId: string | null,
  pvAnteil: number,
  fields: Partial<Stromvertrag> & Pick<Stromvertrag, "status" | "von">,
): Stromvertrag {
  const base = { ...KONDITIONEN, verbrauchGeschaetztKwh: null, abschlagManuell: false, preiseAbweichend: false, bis: null, ...fields };
  const berechnet =
    base.verbrauchGeschaetztKwh === null ? null : berechneAbschlag({
          verbrauchKwh: base.verbrauchGeschaetztKwh,
          pvArbeitspreis: base.pvArbeitspreis ?? KONDITIONEN.pvArbeitspreis,
          reststrompreis: base.reststrompreis ?? KONDITIONEN.reststrompreis,
          grundgebuehr: base.grundgebuehr ?? KONDITIONEN.grundgebuehr,
          pvAnteil,
        });
  return { id, zaehlerId: z.id, belegungId, monatlicherAbschlag: berechnet, ...base };
}

function beispielGebaeude() {
  const pvAnteil = PV_ANTEIL["p-1"];
  const flats = BEISPIEL_MIETER.map((m, i) => ({ m, z: wohnungMeter("p-1", String(i + 1), m.wohnung, { zaehlernummerAlt: m.nummerAlt }) }));
  const allgemein = meter("p-1", "as", "Allgemeinstrom", { art: "allgemeinstrom" satisfies ZaehlerArtKey, zaehlernummerAlt: "1EMH0099001" });
  const waermepumpe = meter("p-1", "wp", "Wärmepumpe", { art: "waermepumpe", bauart: "drei_punkt", zaehlernummerAlt: "1EMH0099002" });

  // Whg 3: Elif Yildiz moved out on 30 November, Paul Neumann moved in on 1 December. Both rows stay.
  const whg3 = flats[2].z;
  const ausgezogen = tenancy("b-p-1-3-alt", whg3.id, "Elif", "Yildiz", "2022-04-01", "2026-11-30");
  const belegungen = [ausgezogen, ...flats.map(({ m, z }, i) => tenancy(`b-p-1-${i + 1}`, z.id, m.vorname, m.nachname, i === 2 ? "2026-12-01" : "2021-01-01"))];

  const vertraege = flats.flatMap(({ m, z }, i) => {
    if (m.status === null) return [];
    const von = i === 2 ? "2026-12-01" : "2027-01-01";
    const abweichend = m.wohnung === "Whg 7" ? { preiseAbweichend: true, pvArbeitspreis: 0.25 } : {};
    return [vertrag(`v-p-1-${i + 1}`, z, `b-p-1-${i + 1}`, pvAnteil, { status: m.status, von, verbrauchGeschaetztKwh: m.verbrauch, ...abweichend })];
  });
  vertraege.push(
    vertrag("v-p-1-3-alt", whg3, ausgezogen.id, pvAnteil, { status: "unterschrieben", von: "2026-10-01", bis: "2026-11-30", verbrauchGeschaetztKwh: 2100 }),
    vertrag("v-p-1-as", allgemein, null, pvAnteil, { status: "wartet_auf_unterschrift", von: "2027-01-01", verbrauchGeschaetztKwh: 1500 }),
    vertrag("v-p-1-wp", waermepumpe, null, pvAnteil, {
      status: "nicht_erstellt",
      von: "2027-01-01",
      verbrauchGeschaetztKwh: 4500,
      monatlicherAbschlag: 140,
      abschlagManuell: true,
    }),
  );

  const installation: Installation = { termin: "2027-01-20", todos: ["anmeldung_pv_messkonzept"], gemeldetAt: null, status: null, sendungsnummer: null };
  return { zaehler: [...flats.map((f) => f.z), allgemein, waermepumpe], belegungen, vertraege, installation };
}

function fertigesGebaeude() {
  const pvAnteil = PV_ANTEIL["p-2"];
  const mieter = [
    { wohnung: "EG links", vorname: "Greta", nachname: "Schulz", verbrauch: 2200 },
    { wohnung: "1. OG links", vorname: "Hakan", nachname: "Aydin", verbrauch: 2600 },
    { wohnung: "2. OG rechts", vorname: "Ines", nachname: "Roth", verbrauch: 1700 },
  ];
  const d4d = (n: number) => `1EBZ01000${String(87000 + n)}`;
  const flats = mieter.map((m, i) => ({ m, z: wohnungMeter("p-2", String(i + 1), m.wohnung, { einbaudatum: "2026-10-12", zaehlernummerD4d: d4d(i + 1) }) }));
  const allgemein = meter("p-2", "as", "Allgemeinstrom", { art: "allgemeinstrom", einbaudatum: "2026-10-12", zaehlernummerD4d: d4d(9) });
  const pv = meter("p-2", "pv", "PV-Erzeugung", { art: "pv_erzeugung", mieterstrom: false, einbaudatum: "2026-10-14" });
  const summe = meter("p-2", "sz", "Summenzähler", { art: "summenzaehler", mieterstrom: false, bauart: "drei_punkt", einbaudatum: "2026-10-14" });

  const belegungen = flats.map(({ m, z }, i) => tenancy(`b-p-2-${i + 1}`, z.id, m.vorname, m.nachname, "2020-06-01"));
  const signed = { status: "unterschrieben" as const, von: "2026-12-01" };
  const vertraege = [
    ...flats.map(({ m, z }, i) => vertrag(`v-p-2-${i + 1}`, z, `b-p-2-${i + 1}`, pvAnteil, { ...signed, verbrauchGeschaetztKwh: m.verbrauch })),
    vertrag("v-p-2-as", allgemein, null, pvAnteil, { ...signed, verbrauchGeschaetztKwh: 1300 }),
  ];
  const installation: Installation = {
    termin: "2026-10-12",
    todos: ["anmeldung_pv_messkonzept", "installation_pv", "fertigmeldung_pv", "hauptzaehler_z1", "hardware_installiert", "dokumentation"],
    gemeldetAt: "2026-10-15T09:30:00.000Z",
    status: "abgeschlossen",
    sendungsnummer: "00340434161094042557",
  };
  // Readings for the December 2026 bill. The end reading of 2. OG rechts is missing on purpose, so the billing page
  // shows an open point.
  const stand = (z: ZaehlerDaten, datum: string, wert: number): Zaehlerstand => ({ id: `zs-${z.id}-${datum}`, zaehlerId: z.id, datum, stand: wert, quelle: "import" });
  const zaehlerstaende = [
    stand(flats[0].z, "2026-12-01", 412.4),
    stand(flats[0].z, "2027-01-03", 598.9),
    stand(flats[1].z, "2026-12-01", 380.0),
    stand(flats[1].z, "2026-12-31", 611.25),
    stand(flats[2].z, "2026-12-01", 295.7),
    stand(allgemein, "2026-12-01", 140.0),
    stand(allgemein, "2026-12-31", 252.6),
  ];
  return { zaehler: [...flats.map((f) => f.z), allgemein, pv, summe], belegungen, vertraege, installation, zaehlerstaende };
}

export function seedOnboarding() {
  const beispiel = beispielGebaeude();
  const fertig = fertigesGebaeude();
  const zaehler = [...beispiel.zaehler, ...fertig.zaehler];
  return {
    zaehler,
    wohnungen: zaehler.flatMap((z): WohnungDaten[] => (z.wohnungId ? [{ id: z.wohnungId, projektId: z.projektId, bezeichnung: z.bezeichnung }] : [])),
    belegungen: [...beispiel.belegungen, ...fertig.belegungen],
    stromvertraege: [...beispiel.vertraege, ...fertig.vertraege],
    zaehlerstaende: fertig.zaehlerstaende,
    /** Spread into the MockProjekt rows. Projekte without an entry have no PV share and no installation data yet. */
    projekte: {
      "p-1": { pvAnteilPrognose: PV_ANTEIL["p-1"], installation: beispiel.installation },
      "p-2": { pvAnteilPrognose: PV_ANTEIL["p-2"], installation: fertig.installation },
    },
  };
}
