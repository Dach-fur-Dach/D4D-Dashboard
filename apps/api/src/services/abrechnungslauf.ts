import {
  abrechnungsnummer,
  abrechnungsnummerPraefix,
  abrechnungsModell,
  baueAbrechnungspositionen,
  erstellbar,
  normalisiereZaehlernummer,
  STAND_TOLERANZ_TAGE,
  summiereAbrechnung,
  uebersichtZeile,
  zaehlerNachNummer,
  type AbrechnungDetail,
  type AbrechnungKopf,
  type AbrechnungslaufInput,
  type AbrechnungUebersichtZeile,
  type AbrechnungZaehlerInput,
  type ZaehlerstandImport,
  type ZaehlerstandImportErgebnis,
  type ZaehlerstandInput,
} from "@d4d/shared";
import { and, asc, eq, inArray, like, sql } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Db, DbOrTx } from "../db/client";
import { abrechnung, abrechnungslauf, abrechnungslaufZaehler, belegung, kunde, projekt, stromvertrag, zaehler, zaehlerstand } from "../db/schema";
import { conflict, HttpError, notFound } from "../http/errors";
import { changedFields } from "../validation/fields";
import { writeAudit } from "./audit";
import { kundeSummaryColumns } from "./projekt";

/*
 * The admin billing run (decided 2026-12-07). Positions are never stored while the year is open: they are computed from
 * the contracts, the Zählerstände and the overrides with the same shared function the mock uses. "Abrechnungen erstellen"
 * writes one `abrechnung` row per position and locks the year's inputs until the status goes back to "in_bearbeitung".
 */

const GESPERRT = ["erstellt", "verschickt"] as const;
const gesperrt = (status: string) => (GESPERRT as readonly string[]).includes(status);
const abrechnungGesperrt = () => conflict("abrechnung_erstellt");

/* ---------------- loading ---------------- */

/** Readings far enough around the year to cover every period boundary inside it. */
const staendeImJahr = (jahr: number) =>
  sql`${zaehlerstand.datum} BETWEEN (make_date(${jahr}, 1, 1) - ${STAND_TOLERANZ_TAGE}::int) AND (make_date(${jahr}, 12, 31) + ${STAND_TOLERANZ_TAGE}::int)`;

/** All rows the positions of one year need, for one Projekt or for all of them (admin only, never scoped to a Kunde). */
async function ladeJahr(db: DbOrTx, jahr: number, projektId?: string) {
  const imProjekt = projektId === undefined ? undefined : eq(zaehler.projektId, projektId);
  const [projekte, zaehlerRows, vertraege, belegungen, staende, laeufe, eingaben] = await Promise.all([
    db
      .select({ id: projekt.id, kundeId: projekt.kundeId, projektname: projekt.projektname, vermieter: kundeSummaryColumns.kundeName, umsatzsteuer: kunde.umsatzsteuerpflichtig })
      .from(projekt)
      .innerJoin(kunde, eq(kunde.id, projekt.kundeId))
      .where(projektId === undefined ? undefined : eq(projekt.id, projektId))
      .orderBy(asc(projekt.projektname)),
    db.select().from(zaehler).where(imProjekt),
    db.select({ v: stromvertrag }).from(stromvertrag).innerJoin(zaehler, eq(zaehler.id, stromvertrag.zaehlerId)).where(imProjekt),
    db
      .select({ id: belegung.id, vorname: belegung.vorname, nachname: belegung.nachname })
      .from(belegung)
      .innerJoin(zaehler, eq(zaehler.id, belegung.zaehlerId))
      .where(imProjekt),
    db
      .select({ s: zaehlerstand })
      .from(zaehlerstand)
      .innerJoin(zaehler, eq(zaehler.id, zaehlerstand.zaehlerId))
      .where(and(imProjekt, staendeImJahr(jahr)))
      .orderBy(asc(zaehlerstand.datum)),
    db
      .select()
      .from(abrechnungslauf)
      .where(and(eq(abrechnungslauf.jahr, jahr), projektId === undefined ? undefined : eq(abrechnungslauf.projektId, projektId))),
    db
      .select({ e: abrechnungslaufZaehler, projektId: abrechnungslauf.projektId })
      .from(abrechnungslaufZaehler)
      .innerJoin(abrechnungslauf, eq(abrechnungslauf.id, abrechnungslaufZaehler.abrechnungslaufId))
      .where(and(eq(abrechnungslauf.jahr, jahr), projektId === undefined ? undefined : eq(abrechnungslauf.projektId, projektId))),
  ]);
  return { projekte, zaehler: zaehlerRows, vertraege: vertraege.map((r) => r.v), belegungen, staende: staende.map((r) => r.s), laeufe, eingaben };
}

type Jahresdaten = Awaited<ReturnType<typeof ladeJahr>>;
type ProjektKopf = Jahresdaten["projekte"][number];

function positionenFuer(d: Jahresdaten, p: ProjektKopf, jahr: number) {
  const zaehlerRows = d.zaehler.filter((z) => z.projektId === p.id);
  const ids = new Set(zaehlerRows.map((z) => z.id));
  const lauf = d.laeufe.find((l) => l.projektId === p.id);
  return baueAbrechnungspositionen({
    jahr,
    laufAutarkieProzent: lauf?.autarkieProzent ?? null,
    zaehler: zaehlerRows,
    vertraege: d.vertraege.filter((v) => ids.has(v.zaehlerId)),
    belegungen: d.belegungen,
    staende: d.staende.filter((s) => ids.has(s.zaehlerId)),
    eingaben: d.eingaben.filter((e) => e.projektId === p.id).map(({ e }) => e),
  });
}

function kopfFuer(d: Jahresdaten, p: ProjektKopf, jahr: number): AbrechnungKopf {
  const lauf = d.laeufe.find((l) => l.projektId === p.id);
  return {
    projektId: p.id,
    kundeId: p.kundeId,
    projektname: p.projektname,
    vermieter: p.vermieter,
    jahr,
    status: lauf?.status ?? "offen",
    umsatzsteuer: p.umsatzsteuer === true,
    notiz: lauf?.notiz ?? "",
  };
}

/** One row per Projekt that has a contract in the year or was already worked on for it. */
export async function getAbrechnungUebersicht(db: Db, jahr: number): Promise<AbrechnungUebersichtZeile[]> {
  const d = await ladeJahr(db, jahr);
  return d.projekte.flatMap((p) => {
    const positionen = positionenFuer(d, p, jahr);
    const bearbeitet = d.laeufe.some((l) => l.projektId === p.id);
    return positionen.length > 0 || bearbeitet ? [uebersichtZeile(kopfFuer(d, p, jahr), positionen)] : [];
  });
}

export async function getAbrechnungDetail(db: DbOrTx, projektId: string, jahr: number): Promise<AbrechnungDetail> {
  const d = await ladeJahr(db, jahr, projektId);
  const p = d.projekte[0];
  if (!p) throw notFound();
  const lauf = d.laeufe[0];
  const positionen = positionenFuer(d, p, jahr);
  const erstellt = lauf
    ? await db
        .select({ id: abrechnung.id, abrechnungsnummer: abrechnung.abrechnungsnummer, stromvertragId: abrechnung.stromvertragId, createdAt: abrechnung.createdAt })
        .from(abrechnung)
        .where(eq(abrechnung.abrechnungslaufId, lauf.id))
        .orderBy(asc(abrechnung.abrechnungsnummer))
    : [];
  return {
    ...kopfFuer(d, p, jahr),
    todo: lauf?.todo ?? "",
    autarkieProzent: lauf?.autarkieProzent ?? null,
    modell: abrechnungsModell(positionen),
    positionen,
    summe: summiereAbrechnung(positionen),
    zaehler: d.zaehler
      .filter((z) => z.mieterstrom)
      .map(({ id, bezeichnung, zaehlernummerD4d, zaehlernummerAlt }) => ({ id, bezeichnung, zaehlernummerD4d, zaehlernummerAlt })),
    zaehlerstaende: d.staende.map(({ id, zaehlerId, datum, stand, quelle }) => ({ id, zaehlerId, datum, stand, quelle })),
    eingaben: d.eingaben.map(({ e }) => ({ zaehlerId: e.zaehlerId, autarkieProzent: e.autarkieProzent, abschlaegeAnzahl: e.abschlaegeAnzahl })),
    erstellt: erstellt.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  };
}

/* ---------------- the year's inputs ---------------- */

/** The year's row, created on first use and locked for the rest of the transaction. */
async function laufFuer(tx: DbOrTx, actor: Principal, projektId: string, jahr: number) {
  const [neu] = await tx.insert(abrechnungslauf).values({ projektId, jahr }).onConflictDoNothing().returning({ id: abrechnungslauf.id });
  if (neu) await writeAudit(tx, actor, { entitaet: "abrechnung", entitaetId: neu.id, projektId, aktion: "anlegen", changes: ["jahr"] });
  const [lauf] = await tx
    .select()
    .from(abrechnungslauf)
    .where(and(eq(abrechnungslauf.projektId, projektId), eq(abrechnungslauf.jahr, jahr)))
    .for("update");
  return lauf;
}

export function updateAbrechnungslauf(db: Db, actor: Principal, projektId: string, jahr: number, input: AbrechnungslaufInput) {
  return db.transaction(async (tx) => {
    const lauf = await laufFuer(tx, actor, projektId, jahr);
    if (input.autarkieProzent !== undefined && gesperrt(lauf.status)) throw abrechnungGesperrt();
    if (input.status === "verschickt" && !gesperrt(lauf.status)) throw conflict("abrechnung_nicht_erstellt");
    // Written invoices go back to "in Bearbeitung" for a correction, never to "offen".
    if (input.status === "offen" && gesperrt(lauf.status)) throw abrechnungGesperrt();
    await tx.update(abrechnungslauf).set(input).where(eq(abrechnungslauf.id, lauf.id));
    await writeAudit(tx, actor, { entitaet: "abrechnung", entitaetId: lauf.id, projektId, aktion: "aendern", changes: changedFields(input) });
    return getAbrechnungDetail(tx, projektId, jahr);
  });
}

async function assertZaehlerInProjekt(tx: DbOrTx, projektId: string, zaehlerId: string) {
  const [row] = await tx.select({ id: zaehler.id }).from(zaehler).where(and(eq(zaehler.id, zaehlerId), eq(zaehler.projektId, projektId)));
  if (!row) throw notFound();
}

/** Saves the overrides of one Zähler; both null removes the row, so the defaults apply again. */
export function setAbrechnungZaehler(db: Db, actor: Principal, projektId: string, jahr: number, zaehlerId: string, input: AbrechnungZaehlerInput) {
  return db.transaction(async (tx) => {
    await assertZaehlerInProjekt(tx, projektId, zaehlerId);
    const lauf = await laufFuer(tx, actor, projektId, jahr);
    if (gesperrt(lauf.status)) throw abrechnungGesperrt();
    const key = and(eq(abrechnungslaufZaehler.abrechnungslaufId, lauf.id), eq(abrechnungslaufZaehler.zaehlerId, zaehlerId));
    if (input.autarkieProzent === null && input.abschlaegeAnzahl === null) {
      await tx.delete(abrechnungslaufZaehler).where(key);
    } else {
      await tx
        .insert(abrechnungslaufZaehler)
        .values({ abrechnungslaufId: lauf.id, zaehlerId, ...input })
        .onConflictDoUpdate({ target: [abrechnungslaufZaehler.abrechnungslaufId, abrechnungslaufZaehler.zaehlerId], set: input });
    }
    await writeAudit(tx, actor, { entitaet: "abrechnung", entitaetId: lauf.id, projektId, aktion: "aendern", changes: ["zaehler", ...changedFields(input)] });
    return getAbrechnungDetail(tx, projektId, jahr);
  });
}

/* ---------------- Zählerstände ---------------- */

const standUpsert = (quelle: "manuell" | "import") => ({
  target: [zaehlerstand.zaehlerId, zaehlerstand.datum],
  set: { stand: sql`excluded.stand`, quelle },
});

export function saveZaehlerstand(db: Db, actor: Principal, projektId: string, input: ZaehlerstandInput) {
  return db.transaction(async (tx) => {
    await assertZaehlerInProjekt(tx, projektId, input.zaehlerId);
    const [row] = await tx
      .insert(zaehlerstand)
      .values({ ...input, quelle: "manuell" })
      .onConflictDoUpdate(standUpsert("manuell"))
      .returning();
    await writeAudit(tx, actor, { entitaet: "zaehlerstand", entitaetId: row.id, projektId, aktion: "anlegen", changes: ["datum", "stand"] });
    return { id: row.id, zaehlerId: row.zaehlerId, datum: row.datum, stand: row.stand, quelle: row.quelle };
  });
}

/** One reading of a Zähler in this Projekt, with its meter's label, for the MCP delete preview. */
export async function getZaehlerstand(db: Db, projektId: string, standId: string) {
  const [row] = await db
    .select({ id: zaehlerstand.id, datum: zaehlerstand.datum, stand: zaehlerstand.stand, zaehlerId: zaehler.id, zaehler: zaehler.bezeichnung })
    .from(zaehlerstand)
    .innerJoin(zaehler, eq(zaehler.id, zaehlerstand.zaehlerId))
    .where(and(eq(zaehlerstand.id, standId), eq(zaehler.projektId, projektId)));
  if (!row) throw notFound();
  return row;
}

export function deleteZaehlerstand(db: Db, actor: Principal, projektId: string, standId: string) {
  return db.transaction(async (tx) => {
    const imProjekt = tx.select({ id: zaehler.id }).from(zaehler).where(eq(zaehler.projektId, projektId));
    const [row] = await tx
      .delete(zaehlerstand)
      .where(and(eq(zaehlerstand.id, standId), inArray(zaehlerstand.zaehlerId, imProjekt)))
      .returning({ id: zaehlerstand.id });
    if (!row) throw notFound();
    await writeAudit(tx, actor, { entitaet: "zaehlerstand", entitaetId: standId, projektId, aktion: "loeschen", changes: [] });
  });
}

/** Matches each row to a Zähler of this Projekt by D4D or old number. A second row for the same meter and day wins. */
export function importZaehlerstaende(db: Db, actor: Principal, projektId: string, input: ZaehlerstandImport): Promise<ZaehlerstandImportErgebnis> {
  return db.transaction(async (tx) => {
    const meters = await tx
      .select({ id: zaehler.id, d4d: zaehler.zaehlernummerD4d, alt: zaehler.zaehlernummerAlt })
      .from(zaehler)
      .where(eq(zaehler.projektId, projektId));
    const byNummer = zaehlerNachNummer(meters.map((m) => ({ id: m.id, nummern: [m.d4d, m.alt] })));
    const rows = new Map<string, { zaehlerId: string; datum: string; stand: number; quelle: "import" }>();
    const nichtGefunden = new Set<string>();
    for (const z of input.zeilen) {
      const zaehlerId = byNummer.get(normalisiereZaehlernummer(z.zaehlernummer));
      if (zaehlerId) rows.set(`${zaehlerId}|${z.datum}`, { zaehlerId, datum: z.datum, stand: z.stand, quelle: "import" });
      else nichtGefunden.add(z.zaehlernummer);
    }
    if (rows.size > 0) {
      await tx.insert(zaehlerstand).values([...rows.values()]).onConflictDoUpdate(standUpsert("import"));
      await writeAudit(tx, actor, { entitaet: "zaehlerstand", entitaetId: projektId, projektId, aktion: "anlegen", changes: ["import"] });
    }
    return { gespeichert: rows.size, nichtGefunden: [...nichtGefunden] };
  });
}

/* ---------------- Abrechnungen erstellen ---------------- */

/** The next free sequence number for an invoice number prefix, across all Projekte (the number is unique). */
async function naechsteLaufnummer(tx: DbOrTx, praefix: string): Promise<number> {
  const [row] = await tx
    .select({ max: sql<number | null>`max(right(${abrechnung.abrechnungsnummer}, 3)::int)` })
    .from(abrechnung)
    .where(like(abrechnung.abrechnungsnummer, `${praefix}%`));
  return (row?.max ?? 0) + 1;
}

export function erstelleAbrechnungen(db: Db, actor: Principal, projektId: string, jahr: number) {
  return db.transaction(async (tx) => {
    const lauf = await laufFuer(tx, actor, projektId, jahr);
    const detail = await getAbrechnungDetail(tx, projektId, jahr);
    const grund = erstellbar(detail);
    if (grund) throw new HttpError(409, gesperrt(lauf.status) ? "abrechnung_erstellt" : "abrechnung_nicht_bereit");
    // One writer of invoice numbers at a time, so two runs cannot take the same sequence number.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('abrechnungsnummer'))`);
    for (const p of detail.positionen) {
      const e = p.ergebnis;
      const praefix = abrechnungsnummerPraefix(jahr, detail.projektname, p.zaehlernummer);
      if (!e || !praefix || !p.anfangsstand || !p.endstand) throw new HttpError(409, "abrechnung_nicht_bereit");
      await tx.insert(abrechnung).values({
        stromvertragId: p.vertragId,
        abrechnungslaufId: lauf.id,
        abrechnungsnummer: abrechnungsnummer(praefix, await naechsteLaufnummer(tx, praefix)),
        zeitraumVon: p.von,
        zeitraumBis: p.bis,
        anfangszaehlerstand: p.anfangsstand.stand,
        endzaehlerstand: p.endstand.stand,
        verbrauchGesamtKwh: e.verbrauchKwh,
        verbrauchHochgerechnetKwh: e.verbrauchHochgerechnetKwh,
        pvAnteilKwh: e.pvKwh,
        netzanteilKwh: e.netzKwh,
        autarkieQuote: p.autarkieProzent,
        gutschriftNachzahlung: e.saldo,
        neuerAbschlag: e.neuerAbschlag,
        monate: e.monate,
        grundgebuehr: p.grundgebuehr,
        pvArbeitspreis: p.pvArbeitspreis,
        reststrompreis: p.reststrompreis,
        monatlicherAbschlag: p.monatlicherAbschlag,
        abschlaegeAnzahl: p.abschlaegeAnzahl,
        kostenPv: e.kostenPv,
        kostenNetz: e.kostenNetz,
        kostenGrundgebuehr: e.kostenGrundgebuehr,
        kostenGesamt: e.kostenGesamt,
        abschlaegeSumme: e.abschlaegeSumme,
      });
    }
    await tx.update(abrechnungslauf).set({ status: "erstellt", erstelltAt: new Date() }).where(eq(abrechnungslauf.id, lauf.id));
    await writeAudit(tx, actor, { entitaet: "abrechnung", entitaetId: lauf.id, projektId, aktion: "anlegen", changes: ["abrechnungen"] });
    return getAbrechnungDetail(tx, projektId, jahr);
  });
}
