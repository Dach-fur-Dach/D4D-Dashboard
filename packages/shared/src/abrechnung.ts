import { z } from "zod";
import type { Belegung, Stromvertrag, StromvertragStatus, ZaehlerDaten } from "./index";
import { berechneAbschlag } from "./index";

/*
 * Annual billing (Abrechnung), admin only. Follows the D4D billing sheet "Abrechnungen 2025/2026": one position per
 * Stromvertrag and year, prices from the contract, readings from the Zählerstände. Amounts are EUR, prices EUR per kWh.
 * The sheet's formulas were taken over one to one (decided 2026-12-07, docs/DECISIONS.md).
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Gültiges Datum angeben");
const nonNegative = (label: string) =>
  z.number({ required_error: `${label} angeben`, invalid_type_error: `${label} angeben` }).min(0, "Wert darf nicht negativ sein");
const prozent = (label: string) => nonNegative(label).max(100, "Prozent zwischen 0 und 100 angeben");

/* ---------- Status of a Projekt's billing year ---------- */

/** Order follows the work: "erstellt" means the invoices exist, "verschickt" that they reached the tenants. */
export const ABRECHNUNG_STATUS = ["offen", "in_bearbeitung", "erstellt", "verschickt"] as const;
export type AbrechnungStatus = (typeof ABRECHNUNG_STATUS)[number];
export const ABRECHNUNG_STATUS_LABEL: Record<AbrechnungStatus, string> = {
  offen: "Offen",
  in_bearbeitung: "In Bearbeitung",
  erstellt: "Erstellt",
  verschickt: "Verschickt",
};

/** Inputs of one Projekt and year. `erstellt` is set by "Abrechnungen erstellen" only, never by hand. */
export const abrechnungslaufInputSchema = z
  .object({
    status: z.enum(["offen", "in_bearbeitung", "verschickt"]),
    notiz: z.string().trim().max(2000, "Maximal 2000 Zeichen"),
    todo: z.string().trim().max(2000, "Maximal 2000 Zeichen"),
    /** Default PV share of every position. Null: 100 % where PV and Reststrom cost the same (Mischpreis), else missing. */
    autarkieProzent: prozent("Autarkie").nullable(),
  })
  .partial()
  .strict();
export type AbrechnungslaufInput = z.infer<typeof abrechnungslaufInputSchema>;

/** Per-Zähler overrides for one year. Null falls back to the default. */
export const abrechnungZaehlerInputSchema = z
  .object({
    autarkieProzent: prozent("Autarkie").nullable(),
    abschlaegeAnzahl: nonNegative("Anzahl Abschläge").int("Ganze Zahl angeben").max(12, "Höchstens 12 Abschläge").nullable(),
  })
  .strict();
export type AbrechnungZaehlerInput = z.infer<typeof abrechnungZaehlerInputSchema>;

export interface AbrechnungZaehlerEingabe extends AbrechnungZaehlerInput {
  zaehlerId: string;
}

/* ---------- Zählerstände ---------- */

export const ZAEHLERSTAND_QUELLEN = ["manuell", "import"] as const;
export type ZaehlerstandQuelle = (typeof ZAEHLERSTAND_QUELLEN)[number];

export interface Zaehlerstand {
  id: string;
  zaehlerId: string;
  datum: string;
  /** kWh. */
  stand: number;
  quelle: ZaehlerstandQuelle;
}

const standKwh = nonNegative("Zählerstand").max(1_000_000_000, "Wert ist zu groß");

/** One reading per Zähler and day: saving a second one on the same day replaces it. */
export const zaehlerstandInputSchema = z.object({ zaehlerId: z.string().min(1), datum: isoDate, stand: standKwh }).strict();
export type ZaehlerstandInput = z.infer<typeof zaehlerstandInputSchema>;

/** Rows of the CSV template "Zählernummer;Datum;Zählerstand", already parsed in the browser. */
export const zaehlerstandImportSchema = z
  .object({
    zeilen: z
      .array(z.object({ zaehlernummer: z.string().trim().min(1, "Zählernummer angeben").max(50), datum: isoDate, stand: standKwh }).strict())
      .min(1, "Die Datei enthält keine Zeilen")
      .max(500, "Höchstens 500 Zeilen pro Import"),
  })
  .strict();
export type ZaehlerstandImport = z.infer<typeof zaehlerstandImportSchema>;

export interface ZaehlerstandImportErgebnis {
  gespeichert: number;
  /** Zählernummern of the file that match no Zähler of this Projekt. */
  nichtGefunden: string[];
}

/** Matches D4D or old meter numbers regardless of spaces and case. */
export const normalisiereZaehlernummer = (nummer: string) => nummer.replace(/\s+/g, "").toUpperCase();

/** Normalised D4D and old numbers to the Zähler id. A number two meters share is left out, so an import reports it as not found. */
export function zaehlerNachNummer(zaehler: { id: string; nummern: (string | null)[] }[]): Map<string, string> {
  const byNummer = new Map<string, string>();
  const mehrdeutig = new Set<string>();
  for (const z of zaehler) {
    for (const n of new Set(z.nummern.filter((x): x is string => !!x).map(normalisiereZaehlernummer))) {
      if (byNummer.has(n) && byNummer.get(n) !== z.id) mehrdeutig.add(n);
      byNummer.set(n, z.id);
    }
  }
  for (const n of mehrdeutig) byNummer.delete(n);
  return byNummer;
}

/**
 * A reading counts for a period boundary when it lies within this many days before a start or after an end, because
 * meters are often read a few days late ("abgelesen 10.01.").
 */
export const STAND_TOLERANZ_TAGE = 31;

/* ---------- Date helpers (UTC, ISO dates) ---------- */

const DAY_MS = 86_400_000;
const toDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (iso: string, days: number) => toIso(new Date(toDate(iso).getTime() + days * DAY_MS));
const daysInMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
const monthIndex = (d: Date) => d.getUTCFullYear() * 12 + d.getUTCMonth();

/**
 * Billed months as the sheet counts them: the share of days in the first and last month, plus every full month between.
 * 08.08. to 31.12. gives 24/31 + 3 + 1 = 4.774; a calendar year gives exactly 12.
 */
export function abrechnungsMonate(von: string, bis: string): number {
  const a = toDate(von);
  const b = toDate(bis);
  if (b < a) return 0;
  if (monthIndex(a) === monthIndex(b)) return (b.getUTCDate() - a.getUTCDate() + 1) / daysInMonth(a);
  const ersterMonat = (daysInMonth(a) - a.getUTCDate() + 1) / daysInMonth(a);
  const volleMonate = monthIndex(b) - monthIndex(a) - 1;
  const letzterMonat = b.getUTCDate() === daysInMonth(b) ? 1 : b.getUTCDate() / daysInMonth(b);
  return ersterMonat + volleMonate + letzterMonat;
}

/** Abschläge due in a period: one per calendar month it touches (08.08. to 31.12. gives 5, as in the sheet). */
export function faelligeAbschlaege(von: string, bis: string): number {
  const a = toDate(von);
  const b = toDate(bis);
  return b < a ? 0 : monthIndex(b) - monthIndex(a) + 1;
}

/* ---------- One position ---------- */

export interface PositionEingaben {
  von: string;
  bis: string;
  anfangsstand: number;
  endstand: number;
  /** EUR per month. */
  grundgebuehr: number;
  pvArbeitspreis: number;
  reststrompreis: number;
  /** EUR per month, as in the contract. */
  monatlicherAbschlag: number;
  /** 0 to 1. */
  autarkie: number;
  abschlaegeAnzahl: number;
}

export interface PositionErgebnis {
  monate: number;
  verbrauchKwh: number;
  /** Consumption scaled to twelve months, the base of the new Abschlag. */
  verbrauchHochgerechnetKwh: number;
  pvKwh: number;
  netzKwh: number;
  kostenPv: number;
  kostenNetz: number;
  kostenGrundgebuehr: number;
  kostenGesamt: number;
  abschlaegeSumme: number;
  /** Abschläge minus Kosten: positive is a Gutschrift, negative a Nachzahlung (as the sheet computes it). */
  saldo: number;
  /** EUR per month in whole euros, from berechneAbschlag. Null when the period has no length. */
  neuerAbschlag: number | null;
}

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;
const cents = (value: number) => round(value, 2);

export function berechneAbrechnungsposition(e: PositionEingaben): PositionErgebnis {
  const monate = abrechnungsMonate(e.von, e.bis);
  const verbrauchKwh = round(e.endstand - e.anfangsstand, 3);
  const pvKwh = round(verbrauchKwh * e.autarkie, 3);
  const netzKwh = round(verbrauchKwh - pvKwh, 3);
  const verbrauchHochgerechnetKwh = monate > 0 ? round((verbrauchKwh * 12) / monate, 3) : 0;
  const kostenPv = cents(pvKwh * e.pvArbeitspreis);
  const kostenNetz = cents(netzKwh * e.reststrompreis);
  const kostenGrundgebuehr = cents(monate * e.grundgebuehr);
  const kostenGesamt = cents(kostenPv + kostenNetz + kostenGrundgebuehr);
  const abschlaegeSumme = cents(e.monatlicherAbschlag * e.abschlaegeAnzahl);
  const neuerAbschlag =
    monate > 0
      ? berechneAbschlag({
          verbrauchKwh: verbrauchHochgerechnetKwh,
          pvArbeitspreis: e.pvArbeitspreis,
          reststrompreis: e.reststrompreis,
          grundgebuehr: e.grundgebuehr,
          pvAnteil: e.autarkie,
        })
      : null;
  return {
    monate: round(monate, 4),
    verbrauchKwh,
    verbrauchHochgerechnetKwh,
    pvKwh,
    netzKwh,
    kostenPv,
    kostenNetz,
    kostenGrundgebuehr,
    kostenGesamt,
    abschlaegeSumme,
    saldo: cents(abschlaegeSumme - kostenGesamt),
    neuerAbschlag,
  };
}

/* ---------- Positions of a Projekt and year ---------- */

export const ABRECHNUNG_PROBLEME = {
  nicht_unterschrieben: "Vertrag nicht unterschrieben",
  preise_fehlen: "Preise im Vertrag fehlen",
  abschlag_fehlt: "Abschlag im Vertrag fehlt",
  anfangsstand_fehlt: "Anfangsstand fehlt",
  endstand_fehlt: "Endstand fehlt",
  stand_rueckwaerts: "Endstand liegt unter dem Anfangsstand",
  autarkie_fehlt: "Autarkie fehlt",
  zaehlernummer_fehlt: "Zählernummer fehlt",
  zeitraum_ein_tag: "Zeitraum ist nur ein Tag lang",
  vertragsbeginn_fehlt: "Vertragsbeginn fehlt",
} as const;
export type AbrechnungProblem = keyof typeof ABRECHNUNG_PROBLEME;

export interface StandAmStichtag {
  datum: string;
  stand: number;
}

export interface AbrechnungsPosition {
  vertragId: string;
  zaehlerId: string;
  zaehlerBezeichnung: string;
  /** D4D number, else the old one. */
  zaehlernummer: string | null;
  /** Null: the Vermieter is the counterparty (Allgemeinstrom, Wärmepumpe). */
  mieterName: string | null;
  belegungId: string | null;
  mieterVorname: string | null;
  mieterNachname: string | null;
  vertragStatus: StromvertragStatus;
  /** The contract's own dates; `von` and `bis` above are clipped to the year. Null: a signed contract without a start date. */
  vertragVon: string | null;
  vertragBis: string | null;
  von: string;
  bis: string;
  anfangsstand: StandAmStichtag | null;
  endstand: StandAmStichtag | null;
  grundgebuehr: number | null;
  pvArbeitspreis: number | null;
  reststrompreis: number | null;
  monatlicherAbschlag: number | null;
  /** 0 to 100, after the fallbacks. Null when missing. */
  autarkieProzent: number | null;
  autarkieUeberschrieben: boolean;
  abschlaegeAnzahl: number;
  abschlaegeUeberschrieben: boolean;
  ergebnis: PositionErgebnis | null;
  probleme: AbrechnungProblem[];
}

export interface AbrechnungsQuelle {
  jahr: number;
  laufAutarkieProzent: number | null;
  zaehler: Pick<ZaehlerDaten, "id" | "bezeichnung" | "zaehlernummerD4d" | "zaehlernummerAlt" | "mieterstrom">[];
  vertraege: Stromvertrag[];
  belegungen: Pick<Belegung, "id" | "vorname" | "nachname">[];
  staende: Pick<Zaehlerstand, "zaehlerId" | "datum" | "stand">[];
  eingaben: AbrechnungZaehlerEingabe[];
}

/** The latest reading on or shortly before a start date. */
function standZumStart(staende: AbrechnungsQuelle["staende"], datum: string): StandAmStichtag | null {
  const fruehestens = addDays(datum, -STAND_TOLERANZ_TAGE);
  const passend = staende.filter((s) => s.datum <= datum && s.datum >= fruehestens).sort((a, b) => b.datum.localeCompare(a.datum));
  return passend[0] ? { datum: passend[0].datum, stand: passend[0].stand } : null;
}

/**
 * A period starts at the reading the period before it ends on (the day before), so a tenant change or the year
 * boundary never counts the stretch between two readings twice. Only without such a reading does it look back.
 */
function standAmBeginn(staende: AbrechnungsQuelle["staende"], datum: string): StandAmStichtag | null {
  return standZumEnde(staende, addDays(datum, -1)) ?? standZumStart(staende, datum);
}

/** The earliest reading on or shortly after an end date. */
function standZumEnde(staende: AbrechnungsQuelle["staende"], datum: string): StandAmStichtag | null {
  const spaetestens = addDays(datum, STAND_TOLERANZ_TAGE);
  const passend = staende.filter((s) => s.datum >= datum && s.datum <= spaetestens).sort((a, b) => a.datum.localeCompare(b.datum));
  return passend[0] ? { datum: passend[0].datum, stand: passend[0].stand } : null;
}

/**
 * The part of the contract that lies in the year, or null when they do not meet. A signed contract without a start
 * date covers the year with an open point, so its consumption is never left off the bills unnoticed.
 */
function zeitraumImJahr(v: Pick<Stromvertrag, "von" | "bis" | "status">, jahr: number): { von: string; bis: string } | null {
  if (v.von === null && v.status !== "unterschrieben") return null;
  const jahresbeginn = `${jahr}-01-01`;
  const jahresende = `${jahr}-12-31`;
  const von = v.von !== null && v.von > jahresbeginn ? v.von : jahresbeginn;
  const bis = v.bis !== null && v.bis < jahresende ? v.bis : jahresende;
  return von <= bis ? { von, bis } : null;
}

function mieterName(belegungen: AbrechnungsQuelle["belegungen"], belegungId: string | null): string | null {
  if (belegungId === null) return null;
  const b = belegungen.find((x) => x.id === belegungId);
  const name = [b?.vorname, b?.nachname].filter(Boolean).join(" ");
  return name || "Mieter ohne Namen";
}

/** With equal PV and Reststrom prices (Mischpreis) the split changes nothing, so 100 % is taken, as the sheet says. */
function autarkieFuer(v: Stromvertrag, eingabe: AbrechnungZaehlerEingabe | undefined, laufAutarkie: number | null) {
  if (eingabe?.autarkieProzent != null) return { prozent: eingabe.autarkieProzent, ueberschrieben: true };
  if (laufAutarkie !== null) return { prozent: laufAutarkie, ueberschrieben: false };
  const mischpreis = v.pvArbeitspreis !== null && v.pvArbeitspreis === v.reststrompreis;
  return { prozent: mischpreis ? 100 : null, ueberschrieben: false };
}

/** The last four digits of a meter number, or null when it has fewer. */
function zaehlerstellen(zaehlernummer: string | null): string | null {
  const ziffern = (zaehlernummer ?? "").replace(/\D/g, "");
  return ziffern.length >= 4 ? ziffern.slice(-4) : null;
}

function problemeFuer(
  v: Stromvertrag,
  zeitraum: { von: string; bis: string },
  anfangsstand: StandAmStichtag | null,
  endstand: StandAmStichtag | null,
  autarkieProzent: number | null,
  zaehlernummer: string | null,
): AbrechnungProblem[] {
  const probleme: AbrechnungProblem[] = [];
  if (v.status !== "unterschrieben") probleme.push("nicht_unterschrieben");
  if (v.von === null) probleme.push("vertragsbeginn_fehlt");
  if (v.grundgebuehr === null || v.pvArbeitspreis === null || v.reststrompreis === null) probleme.push("preise_fehlen");
  if (v.monatlicherAbschlag === null) probleme.push("abschlag_fehlt");
  if (!anfangsstand) probleme.push("anfangsstand_fehlt");
  if (!endstand) probleme.push("endstand_fehlt");
  if (anfangsstand && endstand && endstand.stand < anfangsstand.stand) probleme.push("stand_rueckwaerts");
  if (autarkieProzent === null) probleme.push("autarkie_fehlt");
  if (zaehlerstellen(zaehlernummer) === null) probleme.push("zaehlernummer_fehlt");
  if (zeitraum.von === zeitraum.bis) probleme.push("zeitraum_ein_tag");
  return probleme;
}

function positionFuer(q: AbrechnungsQuelle, v: Stromvertrag, zeitraum: { von: string; bis: string }): AbrechnungsPosition {
  const z = q.zaehler.find((x) => x.id === v.zaehlerId);
  const staende = q.staende.filter((s) => s.zaehlerId === v.zaehlerId);
  const eingabe = q.eingaben.find((e) => e.zaehlerId === v.zaehlerId);
  const anfangsstand = standAmBeginn(staende, zeitraum.von);
  const endstand = standZumEnde(staende, zeitraum.bis);
  const autarkie = autarkieFuer(v, eingabe, q.laufAutarkieProzent);
  const abschlaegeAnzahl = eingabe?.abschlaegeAnzahl ?? faelligeAbschlaege(zeitraum.von, zeitraum.bis);
  const zaehlernummer = z?.zaehlernummerD4d ?? z?.zaehlernummerAlt ?? null;
  const probleme = problemeFuer(v, zeitraum, anfangsstand, endstand, autarkie.prozent, zaehlernummer);

  const { grundgebuehr, pvArbeitspreis, reststrompreis, monatlicherAbschlag } = v;
  const ergebnis =
    anfangsstand && endstand && endstand.stand >= anfangsstand.stand && autarkie.prozent !== null &&
    grundgebuehr !== null && pvArbeitspreis !== null && reststrompreis !== null && monatlicherAbschlag !== null
      ? berechneAbrechnungsposition({
          ...zeitraum,
          anfangsstand: anfangsstand.stand,
          endstand: endstand.stand,
          grundgebuehr,
          pvArbeitspreis,
          reststrompreis,
          monatlicherAbschlag,
          autarkie: autarkie.prozent / 100,
          abschlaegeAnzahl,
        })
      : null;

  return {
    vertragId: v.id,
    zaehlerId: v.zaehlerId,
    zaehlerBezeichnung: z?.bezeichnung ?? "Unbekannter Zähler",
    zaehlernummer,
    mieterName: mieterName(q.belegungen, v.belegungId),
    belegungId: v.belegungId,
    mieterVorname: q.belegungen.find((b) => b.id === v.belegungId)?.vorname ?? null,
    mieterNachname: q.belegungen.find((b) => b.id === v.belegungId)?.nachname ?? null,
    vertragStatus: v.status,
    vertragVon: v.von,
    vertragBis: v.bis,
    ...zeitraum,
    anfangsstand,
    endstand,
    grundgebuehr,
    pvArbeitspreis,
    reststrompreis,
    monatlicherAbschlag,
    autarkieProzent: autarkie.prozent,
    autarkieUeberschrieben: autarkie.ueberschrieben,
    abschlaegeAnzahl,
    abschlaegeUeberschrieben: eingabe?.abschlaegeAnzahl != null,
    ergebnis,
    probleme,
  };
}

/** Every Mieterstrom contract that runs in the year (or is signed without a start date) becomes one position, sorted by Zähler and start. */
export function baueAbrechnungspositionen(q: AbrechnungsQuelle): AbrechnungsPosition[] {
  const mieterstrom = new Set(q.zaehler.filter((z) => z.mieterstrom).map((z) => z.id));
  return q.vertraege
    .filter((v) => mieterstrom.has(v.zaehlerId))
    .flatMap((v) => {
      const zeitraum = zeitraumImJahr(v, q.jahr);
      return zeitraum ? [positionFuer(q, v, zeitraum)] : [];
    })
    .sort((a, b) => a.zaehlerBezeichnung.localeCompare(b.zaehlerBezeichnung, "de", { numeric: true }) || a.von.localeCompare(b.von));
}

export interface AbrechnungSumme {
  kostenGesamt: number;
  abschlaegeSumme: number;
  saldo: number;
}

export function summiereAbrechnung(positionen: AbrechnungsPosition[]): AbrechnungSumme {
  const ergebnisse = positionen.flatMap((p) => (p.ergebnis ? [p.ergebnis] : []));
  const summe = (key: keyof AbrechnungSumme) => cents(ergebnisse.reduce((acc, e) => acc + e[key], 0));
  return { kostenGesamt: summe("kostenGesamt"), abschlaegeSumme: summe("abschlaegeSumme"), saldo: summe("saldo") };
}

/* ---------- Invoice numbers ---------- */

/**
 * "AR-2026-TES-2645-" for year, the first three letters of the Projekt name and the last four digits of the meter number.
 * The database check `abrechnung_nummer_format` holds the same rule; the sequence number (001, 002 for a correction) is appended.
 */
export function abrechnungsnummerPraefix(jahr: number, projektname: string | null, zaehlernummer: string | null): string | null {
  const buchstaben = (projektname ?? "").replace(/[^A-Za-zÄÖÜäöü]/g, "").slice(0, 3).toUpperCase();
  const stellen = zaehlerstellen(zaehlernummer);
  return buchstaben.length === 3 && stellen ? `AR-${jahr}-${buchstaben}-${stellen}-` : null;
}

export const abrechnungsnummer = (praefix: string, laufnummer: number) => `${praefix}${String(laufnummer).padStart(3, "0")}`;

/* ---------- What the admin pages receive ---------- */

/** The price model the contracts show: equal PV and Reststrom prices in every contract is a Mischpreis. */
export type AbrechnungsModell = "mischpreis" | "pv_reststrom";

export function abrechnungsModell(positionen: Pick<AbrechnungsPosition, "pvArbeitspreis" | "reststrompreis">[]): AbrechnungsModell | null {
  const bepreist = positionen.filter((p) => p.pvArbeitspreis !== null && p.reststrompreis !== null);
  if (bepreist.length === 0) return null;
  return bepreist.every((p) => p.pvArbeitspreis === p.reststrompreis) ? "mischpreis" : "pv_reststrom";
}

export const ABRECHNUNGS_MODELL_LABEL: Record<AbrechnungsModell, string> = { mischpreis: "Mischpreis", pv_reststrom: "PV + Reststrom" };

/** What the overview and the detail page both show about a Projekt's billing year. */
export interface AbrechnungKopf {
  projektId: string;
  /** The landlord; the admin pages group a landlord's buildings by it. */
  kundeId: string;
  projektname: string | null;
  vermieter: string | null;
  jahr: number;
  status: AbrechnungStatus;
  umsatzsteuer: boolean;
  notiz: string;
}

export interface AbrechnungUebersichtZeile extends AbrechnungKopf {
  positionen: number;
  /** Positions without any problem. */
  bereit: number;
  /** Positions with a start and an end reading. */
  mitZaehlerstaenden: number;
  unterschrieben: number;
  modell: AbrechnungsModell | null;
  saldo: number;
}

export interface ErstellteAbrechnung {
  id: string;
  abrechnungsnummer: string;
  stromvertragId: string;
  createdAt: string;
}

export interface AbrechnungDetail extends AbrechnungKopf {
  todo: string;
  autarkieProzent: number | null;
  modell: AbrechnungsModell | null;
  positionen: AbrechnungsPosition[];
  summe: AbrechnungSumme;
  zaehler: Pick<ZaehlerDaten, "id" | "bezeichnung" | "zaehlernummerD4d" | "zaehlernummerAlt">[];
  zaehlerstaende: Zaehlerstand[];
  eingaben: AbrechnungZaehlerEingabe[];
  erstellt: ErstellteAbrechnung[];
}

/** The overview row of a Projekt, from the same positions the detail page shows. */
export function uebersichtZeile(kopf: AbrechnungKopf, positionen: AbrechnungsPosition[]): AbrechnungUebersichtZeile {
  return {
    ...kopf,
    positionen: positionen.length,
    bereit: positionen.filter((p) => p.probleme.length === 0).length,
    mitZaehlerstaenden: positionen.filter((p) => p.anfangsstand && p.endstand).length,
    unterschrieben: positionen.filter((p) => !p.probleme.includes("nicht_unterschrieben")).length,
    modell: abrechnungsModell(positionen),
    saldo: summiereAbrechnung(positionen).saldo,
  };
}

/** "Abrechnungen erstellen" needs every position free of problems and a Projekt name for the invoice numbers. */
export function erstellbar(d: Pick<AbrechnungDetail, "positionen" | "projektname" | "status" | "jahr">): string | null {
  if (d.status === "erstellt" || d.status === "verschickt") return "Die Abrechnungen sind bereits erstellt.";
  if (d.positionen.length === 0) return "Es gibt keine Verträge in diesem Jahr.";
  if (d.positionen.some((p) => p.probleme.length > 0)) return "Erst alle offenen Punkte der Positionen klären.";
  if (!abrechnungsnummerPraefix(d.jahr, d.projektname, "0000")) return "Der Projektname braucht mindestens drei Buchstaben für die Rechnungsnummer.";
  return null;
}
