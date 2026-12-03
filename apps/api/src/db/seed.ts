import { sql } from "drizzle-orm";
import { createDb } from "./client";
import { DEMO_PERSONAS } from "./demo-personas";
import { assertLocalDatabaseUrl } from "./local-only";
import { belegung, kunde, profile, projekt, stromvertrag, wohnung, zaehler } from "./schema";

/**
 * Local demo data, synthetic only. Mirrors the four example cases of the schema handover:
 * Müller (portal live, tenant change in flat 3, an owner contract for the Allgemeinstrom), Berger (VAT, two buildings,
 * one GGV), a new customer with an open invitation, and an admin. Abrechnungen stay empty until the tenant data arrives.
 */
const { db, pool } = createDb(process.env.DATABASE_URL ?? "");

async function assertLocalEmptyDatabase() {
  assertLocalDatabaseUrl(process.env.DATABASE_URL);
  const [{ n }] = await db.execute<{ n: number }>(sql`select count(*)::int as n from kunde`).then((r) => r.rows);
  if (n > 0) throw new Error("Database is not empty. Recreate it with: npm run db:local -w @d4d/api");
}

async function seed() {
  await assertLocalEmptyDatabase();
  const { admin, mueller, berger } = DEMO_PERSONAS;

  await db.transaction(async (tx) => {
    for (const p of [admin, mueller, berger]) {
      await tx.execute(sql`insert into auth.users (id, email) values (${p.userId}, ${p.email})`);
      await tx.insert(profile).values({ userId: p.userId, role: p.role });
    }

    const [kMueller, kBerger, kNeu] = await tx
      .insert(kunde)
      .values([
        {
          userId: mueller.userId, vorname: "Klaus", nachname: "Müller", email: mueller.email, telefon: "+49 30 0000001",
          rechnungsStrasse: "Lindenweg", rechnungsHausnummer: "3", rechnungsPlz: "10115", rechnungsOrt: "Berlin",
          umsatzsteuerpflichtig: false,
        },
        {
          userId: berger.userId, vorname: "Petra", nachname: "Berger", firma: "Berger Hausverwaltung GmbH", email: berger.email,
          telefon: "+49 89 0000002", rechnungsStrasse: "Isarstraße", rechnungsHausnummer: "40", rechnungsPlz: "80469",
          rechnungsOrt: "München", umsatzsteuerpflichtig: true, ustId: "DE123456789",
        },
        { vorname: "Jonas", nachname: "Schmidt", email: "jonas.schmidt@example.test", telefon: "+49 40 0000003" },
      ])
      .returning({ id: kunde.id });

    const preise = { grundgebuehrDefault: 9.5, pvArbeitspreisDefault: 0.27, reststrompreisDefault: 0.32, pvAnteilPrognose: 0.6 };
    const [pMueller, pBerger1, pBerger2] = await tx
      .insert(projekt)
      .values([
        {
          kundeId: kMueller.id, projektname: "Lindenweg 3", objektStrasse: "Lindenweg", objektHausnummer: "3", objektPlz: "10115",
          objektOrt: "Berlin", vertragsstatus: "kundenportal", strompreismodell: "pv_reststrom", ...preise, oekostrom: true,
          reststromAnbieter: "Beispiel Energie", reststromTarif: "Grün 24", startdatum: "2025-07-01", unterschriftAuftrag: true,
          netzbetreiber: "Stromnetz Berlin", messstellenbetreiber: "wmsb", gatewayTyp: "PPC SMGw", gatewaySeriennummer: "EPPC0000000001",
          kundeNotiz: "Schlüssel für den Zählerraum beim Hausmeister.",
        },
        {
          kundeId: kBerger.id, projektname: "Isarstraße 40", objektStrasse: "Isarstraße", objektHausnummer: "40", objektPlz: "80469",
          objektOrt: "München", vertragsstatus: "kundenportal", strompreismodell: "ggv", serviceModell: "premium", ...preise,
          startdatum: "2025-04-01", unterschriftAuftrag: true, netzbetreiber: "SWM Infrastruktur", messstellenbetreiber: "wmsb",
        },
        {
          kundeId: kBerger.id, projektname: "Auer Weg 12", objektStrasse: "Auer Weg", objektHausnummer: "12", objektPlz: "81541",
          objektOrt: "München", vertragsstatus: "installation", strompreismodell: "pv_reststrom", ...preise, unterschriftAuftrag: true,
        },
        { kundeId: kNeu.id, projektname: "Gartenallee 7", vertragsstatus: "beauftragung" },
      ])
      .returning({ id: projekt.id });

    const [wm1, wm2, wm3, wb1, wb2] = await tx
      .insert(wohnung)
      .values([
        { projektId: pMueller.id, bezeichnung: "WE 1, EG links" },
        { projektId: pMueller.id, bezeichnung: "WE 2, 1. OG" },
        { projektId: pMueller.id, bezeichnung: "WE 3, DG" },
        { projektId: pBerger1.id, bezeichnung: "EG" },
        { projektId: pBerger1.id, bezeichnung: "1. OG" },
        { projektId: pBerger2.id, bezeichnung: "EG rechts" },
      ])
      .returning({ id: wohnung.id });

    const [zm1, zm2, zm3, zmAllgemein, , zb1, zb2] = await tx
      .insert(zaehler)
      .values([
        { projektId: pMueller.id, wohnungId: wm1.id, bezeichnung: "WE 1, EG links", art: "unterzaehler", bauart: "ehz", zaehlernummerAlt: "1EMH0010001", zaehlernummerD4d: "1D4D0010001", einbaudatum: "2025-06-20" },
        { projektId: pMueller.id, wohnungId: wm2.id, bezeichnung: "WE 2, 1. OG", art: "unterzaehler", bauart: "ehz", zaehlernummerAlt: "1EMH0010002", zaehlernummerD4d: "1D4D0010002", einbaudatum: "2025-06-20" },
        { projektId: pMueller.id, wohnungId: wm3.id, bezeichnung: "WE 3, DG", art: "unterzaehler", bauart: "ehz", zaehlernummerAlt: "1EMH0010003", zaehlernummerD4d: "1D4D0010003", einbaudatum: "2025-06-20" },
        { projektId: pMueller.id, bezeichnung: "Allgemeinstrom", art: "allgemeinstrom", bauart: "ehz", zaehlernummerD4d: "1D4D0010100", lageZaehlerschrank: "Keller" },
        { projektId: pMueller.id, bezeichnung: "PV-Erzeugung", mieterstrom: false, art: "pv_erzeugung", bauart: "ehz", zaehlernummerD4d: "1D4D0010101", lageZaehlerschrank: "Keller" },
        { projektId: pBerger1.id, wohnungId: wb1.id, bezeichnung: "EG", art: "unterzaehler", bauart: "ehz", zaehlernummerD4d: "1D4D0020001" },
        { projektId: pBerger1.id, wohnungId: wb2.id, bezeichnung: "1. OG", art: "unterzaehler", bauart: "ehz", zaehlernummerD4d: "1D4D0020002" },
        { projektId: pBerger1.id, bezeichnung: "Summenzähler", mieterstrom: false, art: "summenzaehler", bauart: "drei_punkt", zaehlernummerD4d: "1D4D0020100", melo: "DE0000000000000000000000000020100", malo: "50000020100" },
      ])
      .returning({ id: zaehler.id });

    const [bLea, bMurat, bAlt, bSofia, bTom, bNina] = await tx
      .insert(belegung)
      .values([
        { zaehlerId: zm1.id, vorname: "Lea", nachname: "Fischer", von: "2025-07-01" },
        { zaehlerId: zm2.id, vorname: "Murat", nachname: "Kaya", von: "2025-07-01" },
        // Tenant change in WE 3: the old tenancy ended and was anonymised, a new one started the day after.
        {
          zaehlerId: zm3.id, vorname: "anonymisiert", nachname: "anonymisiert", von: "2025-07-01", bis: "2026-01-31",
          anonymisiertAt: new Date("2026-08-01T00:00:00Z"),
        },
        { zaehlerId: zm3.id, vorname: "Sofia", nachname: "Wagner", von: "2026-02-01" },
        { zaehlerId: zb1.id, vorname: "Tom", nachname: "Richter", von: "2025-04-01" },
        { zaehlerId: zb2.id, vorname: "Nina", nachname: "Wolf", von: "2025-04-01" },
      ])
      .returning({ id: belegung.id });

    const vertrag = { status: "unterschrieben" as const, grundgebuehr: 9.5, pvArbeitspreis: 0.27, reststrompreis: 0.32, monatlicherAbschlag: 58, abschlagManuell: true };
    await tx.insert(stromvertrag).values([
      { zaehlerId: zm1.id, belegungId: bLea.id, von: "2025-07-01", ...vertrag },
      { zaehlerId: zm2.id, belegungId: bMurat.id, von: "2025-07-01", ...vertrag, monatlicherAbschlag: 64 },
      { zaehlerId: zm3.id, belegungId: bAlt.id, von: "2025-07-01", bis: "2026-01-31", ...vertrag },
      { zaehlerId: zm3.id, belegungId: bSofia.id, von: "2026-02-01", ...vertrag, monatlicherAbschlag: 52 },
      // The owner is the counterparty of the Allgemeinstrom contract: no Belegung. Abschlag from the formula.
      {
        zaehlerId: zmAllgemein.id, belegungId: null, von: "2025-07-01", ...vertrag, verbrauchGeschaetztKwh: 1800,
        monatlicherAbschlag: 53, abschlagManuell: false,
      },
      { zaehlerId: zb1.id, belegungId: bTom.id, serviceModell: "premium", von: "2025-04-01", ...vertrag },
      { zaehlerId: zb2.id, belegungId: bNina.id, serviceModell: "premium", von: "2025-04-01", ...vertrag },
    ]);
  });

  console.log("Seeded: 3 Kunden, 4 Projekte, 6 Wohnungen, 8 Zähler, 6 Belegungen, 7 Stromverträge.");
  console.log("Jonas Schmidt has no login yet: signing up with jonas.schmidt@example.test links the account.");
}

seed()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
