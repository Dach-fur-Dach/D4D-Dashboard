import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { createDb } from "./client";
import { DEMO_PERSONAS } from "./demo-personas";
import { einladung, kunde, profile, projekt, projektIntern, stromvertrag, wohnung, zaehler } from "./schema";

/**
 * Local demo data, synthetic only. Mirrors the four example cases of the schema handover:
 * Müller (portal live, tenant change in flat 3), Berger (VAT, two buildings, one GGV), a new customer with an open
 * invitation, and an admin. Abrechnungen stay empty until the tenant data arrives.
 */
const { db, pool } = createDb(process.env.DATABASE_URL ?? "");

async function assertLocalEmptyDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "postgres://invalid");
  if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error(`Refusing to seed ${url.hostname}: the seed writes auth.users and is for a local database only`);
  }
  const [{ n }] = await db.execute<{ n: number }>(sql`select count(*)::int as n from kunde`).then((r) => r.rows);
  if (n > 0) throw new Error("Database is not empty. Recreate it with: npm run db:local -w @d4d/api");
}

async function seed() {
  await assertLocalEmptyDatabase();
  const { admin, mueller, berger } = DEMO_PERSONAS;
  const inviteToken = randomBytes(32).toString("base64url");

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

    const preise = { grundgebuehrDefault: 9.5, pvArbeitspreisDefault: 0.27, reststrompreisDefault: 0.32, abschlagDefault: 58 };
    const [pMueller, pBerger1, pBerger2, pNeu] = await tx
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

    await tx.insert(projektIntern).values([
      { projektId: pMueller.id, interneNotiz: "Mieterwechsel WE 3 zum 31.01.2026 abgeschlossen.", anzahlZaehler: 5, jaehrlicheGebuehr: 360, einmaligeGebuehr: 900 },
      { projektId: pBerger1.id, interneNotiz: "GGV mit Summenzähler, Premium.", anzahlZaehler: 4, jaehrlicheGebuehr: 480, einmaligeGebuehr: 1200 },
    ]);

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

    await tx.insert(zaehler).values([
      { projektId: pMueller.id, wohnungId: wm1.id, art: "unterzaehler", bauart: "ehz", zaehlernummerAlt: "1EMH0010001", zaehlernummerD4d: "1D4D0010001", einbaudatum: "2025-06-20" },
      { projektId: pMueller.id, wohnungId: wm2.id, art: "unterzaehler", bauart: "ehz", zaehlernummerAlt: "1EMH0010002", zaehlernummerD4d: "1D4D0010002", einbaudatum: "2025-06-20" },
      { projektId: pMueller.id, wohnungId: wm3.id, art: "unterzaehler", bauart: "ehz", zaehlernummerAlt: "1EMH0010003", zaehlernummerD4d: "1D4D0010003", einbaudatum: "2025-06-20" },
      { projektId: pMueller.id, art: "allgemeinstrom", bauart: "ehz", zaehlernummerD4d: "1D4D0010100", lageZaehlerschrank: "Keller" },
      { projektId: pMueller.id, art: "pv_erzeugung", bauart: "ehz", zaehlernummerD4d: "1D4D0010101", lageZaehlerschrank: "Keller" },
      { projektId: pBerger1.id, wohnungId: wb1.id, art: "unterzaehler", bauart: "ehz", zaehlernummerD4d: "1D4D0020001" },
      { projektId: pBerger1.id, wohnungId: wb2.id, art: "unterzaehler", bauart: "ehz", zaehlernummerD4d: "1D4D0020002" },
      { projektId: pBerger1.id, art: "summenzaehler", bauart: "drei_punkt", zaehlernummerD4d: "1D4D0020100", melo: "DE0000000000000000000000000020100", malo: "50000020100" },
    ]);

    const vertrag = { grundgebuehr: 9.5, pvArbeitspreis: 0.27, reststrompreis: 0.32, monatlicherAbschlag: 58 };
    await tx.insert(stromvertrag).values([
      { wohnungId: wm1.id, vorname: "Lea", nachname: "Fischer", startdatum: "2025-07-01", ...vertrag },
      { wohnungId: wm2.id, vorname: "Murat", nachname: "Kaya", startdatum: "2025-07-01", ...vertrag, monatlicherAbschlag: 64 },
      // Tenant change in WE 3: the old contract ended and was anonymised, a new one started the day after.
      {
        wohnungId: wm3.id, vorname: "anonymisiert", nachname: "anonymisiert", startdatum: "2025-07-01", enddatum: "2026-01-31",
        anonymisiertAt: new Date("2026-08-01T00:00:00Z"), ...vertrag,
      },
      { wohnungId: wm3.id, vorname: "Sofia", nachname: "Wagner", startdatum: "2026-02-01", ...vertrag, monatlicherAbschlag: 52 },
      { wohnungId: wb1.id, vorname: "Tom", nachname: "Richter", serviceModell: "premium", startdatum: "2025-04-01", ...vertrag },
      { wohnungId: wb2.id, vorname: "Nina", nachname: "Wolf", serviceModell: "premium", startdatum: "2025-04-01", ...vertrag },
    ]);

    await tx.insert(einladung).values({
      kundeId: kNeu.id,
      projektId: pNeu.id,
      email: "jonas.schmidt@example.test",
      tokenHash: createHash("sha256").update(inviteToken).digest("hex"),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
  });

  console.log("Seeded: 3 Kunden, 4 Projekte, 6 Wohnungen, 8 Zähler, 6 Stromverträge, 1 open Einladung.");
  console.log(`Demo invitation token for Jonas Schmidt (local only): ${inviteToken}`);
}

seed()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
