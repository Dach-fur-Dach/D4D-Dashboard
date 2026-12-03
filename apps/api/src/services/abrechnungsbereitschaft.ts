// Type-only: the Docker image runs compiled CommonJS, which cannot load the shared package's TypeScript source.
import type { Abrechnungsbereitschaft, BereitschaftCheck, BereitschaftCheckKey, BereitschaftSection, BereitschaftSummary } from "@d4d/shared";
import { eq, inArray } from "drizzle-orm";
import type { Db } from "../db/client";
import { abrechnung, belegung, kunde, projekt, stromvertrag, vertragsstatus, wohnung, zaehler } from "../db/schema";
import { journeyOf } from "./projekt";

/** Mirrors BEREITSCHAFT_CHECKS in packages/shared; a test keeps both equal. */
export const CHECKS: Record<BereitschaftCheckKey, { label: string; blocker: boolean; section: BereitschaftSection }> = {
  vertragsstatus: { label: "Vertragsstatus", blocker: true, section: "vertragsstatus" },
  preise: { label: "Preise und Abschlag", blocker: true, section: "preise" },
  reststrom: { label: "Reststromanbieter und Tarif", blocker: true, section: "preise" },
  netz: { label: "Netzbetreiber, Messstellenbetreiber, Startdatum", blocker: true, section: "basisdaten" },
  unterschrift: { label: "Unterschriebener Auftrag", blocker: true, section: "vertragsstatus" },
  summenzaehler: { label: "Summenzähler", blocker: true, section: "weitereZaehler" },
  wohnungZaehler: { label: "Zähler je Wohneinheit", blocker: true, section: "mieter" },
  wohnungVertrag: { label: "Stromvertrag je Wohneinheit", blocker: true, section: "mieter" },
  doppelteWohnungen: { label: "Doppelte Wohneinheiten", blocker: true, section: "mieter" },
  meloMalo: { label: "MeLo und MaLo", blocker: false, section: "mieter" },
  abrechnungsluecken: { label: "Lücken in den Abrechnungen", blocker: false, section: null },
  steuer: { label: "Steuerliche Angaben", blocker: false, section: "steuer" },
};

/* ---------------- rows the check reads ---------------- */

const projektColumns = {
  id: projekt.id,
  kundeId: projekt.kundeId,
  vertragsstatus: projekt.vertragsstatus,
  grundgebuehrDefault: projekt.grundgebuehrDefault,
  pvArbeitspreisDefault: projekt.pvArbeitspreisDefault,
  reststrompreisDefault: projekt.reststrompreisDefault,
  reststromAnbieter: projekt.reststromAnbieter,
  reststromTarif: projekt.reststromTarif,
  netzbetreiber: projekt.netzbetreiber,
  messstellenbetreiber: projekt.messstellenbetreiber,
  startdatum: projekt.startdatum,
  unterschriftAuftrag: projekt.unterschriftAuftrag,
};
const kundeColumns = { id: kunde.id, umsatzsteuerpflichtig: kunde.umsatzsteuerpflichtig, ustId: kunde.ustId };
const wohnungColumns = { id: wohnung.id, projektId: wohnung.projektId, bezeichnung: wohnung.bezeichnung };
const zaehlerColumns = {
  id: zaehler.id,
  projektId: zaehler.projektId,
  wohnungId: zaehler.wohnungId,
  art: zaehler.art,
  mieterstrom: zaehler.mieterstrom,
  zaehlernummerAlt: zaehler.zaehlernummerAlt,
  zaehlernummerD4d: zaehler.zaehlernummerD4d,
  melo: zaehler.melo,
  malo: zaehler.malo,
};
const vertragColumns = {
  id: stromvertrag.id,
  zaehlerId: stromvertrag.zaehlerId,
  belegungId: stromvertrag.belegungId,
  von: stromvertrag.von,
  bis: stromvertrag.bis,
  grundgebuehr: stromvertrag.grundgebuehr,
  pvArbeitspreis: stromvertrag.pvArbeitspreis,
  reststrompreis: stromvertrag.reststrompreis,
  monatlicherAbschlag: stromvertrag.monatlicherAbschlag,
};
const belegungColumns = {
  id: belegung.id,
  zaehlerId: belegung.zaehlerId,
  vorname: belegung.vorname,
  nachname: belegung.nachname,
  rechnungsadresse: belegung.rechnungsadresse,
  anonymisiertAt: belegung.anonymisiertAt,
};
const abrechnungColumns = { stromvertragId: abrechnung.stromvertragId, zeitraumVon: abrechnung.zeitraumVon, zeitraumBis: abrechnung.zeitraumBis };

export type ProjektFacts = Pick<typeof projekt.$inferSelect, keyof typeof projektColumns>;
export type KundeFacts = Pick<typeof kunde.$inferSelect, keyof typeof kundeColumns>;
export type WohnungFacts = Pick<typeof wohnung.$inferSelect, keyof typeof wohnungColumns>;
export type ZaehlerFacts = Pick<typeof zaehler.$inferSelect, keyof typeof zaehlerColumns>;
export type VertragFacts = Pick<typeof stromvertrag.$inferSelect, keyof typeof vertragColumns>;
export type BelegungFacts = Pick<typeof belegung.$inferSelect, keyof typeof belegungColumns>;
export type AbrechnungFacts = Pick<typeof abrechnung.$inferSelect, keyof typeof abrechnungColumns>;

/** Everything one Projekt's check reads. `heute` is an ISO date (YYYY-MM-DD), passed in so the check stays pure. */
export interface BereitschaftInput {
  projekt: ProjektFacts;
  kunde: KundeFacts | undefined;
  wohnungen: WohnungFacts[];
  zaehler: ZaehlerFacts[];
  vertraege: VertragFacts[];
  belegungen: BelegungFacts[];
  abrechnungen: AbrechnungFacts[];
  heute: string;
}

/* ---------------- dates ---------------- */

const DAY_MS = 86_400_000;
const dayNumber = (isoDate: string) => Date.parse(`${isoDate}T00:00:00Z`) / DAY_MS;

/** The same day n months earlier, clamped to the month's last day (31 March minus one month is 28 or 29 February). */
export function monthsBefore(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

const isActive = (v: VertragFacts, heute: string) => v.bis === null || v.bis >= heute;
const filled = (value: string | null | undefined) => value != null && value.trim() !== "";
const missingList = (labels: string[]) => `Fehlt: ${labels.join(", ")}.`;

/* ---------------- rules: each returns ok and a short German detail ---------------- */

type Outcome = { ok: boolean; detail: string };

function vertragsstatusRule({ projekt: p }: BereitschaftInput): Outcome {
  if (p.vertragsstatus === null) return { ok: false, detail: "Kein Vertragsstatus gesetzt." };
  const label = journeyOf(p.vertragsstatus).schrittLabel;
  const order = vertragsstatus.enumValues;
  if (order.indexOf(p.vertragsstatus) < order.indexOf("kundenportal")) {
    return { ok: false, detail: `Status „${label}“, nötig ist mindestens „Kundenportal“.` };
  }
  return { ok: true, detail: `Status „${label}“.` };
}

const STANDARD_PRICES = [
  { label: "Grundgebühr", field: "grundgebuehrDefault" },
  { label: "PV-Arbeitspreis", field: "pvArbeitspreisDefault" },
  { label: "Reststrompreis", field: "reststrompreisDefault" },
] as const;

/**
 * The standard conditions are set on the Projekt, and every Mieterstrom meter has a running contract with an Abschlag
 * (decided 2026-12-03: the Abschlag belongs to the contract, never to the Projekt).
 */
function preiseRule({ projekt: p, zaehler, vertraege, heute }: BereitschaftInput): Outcome {
  const missing = STANDARD_PRICES.filter((f) => p[f.field] === null).map((f) => f.label);
  const mieterstrom = zaehler.filter((z) => z.mieterstrom);
  const mitAbschlag = new Set(vertraege.filter((v) => isActive(v, heute) && v.monatlicherAbschlag !== null).map((v) => v.zaehlerId));
  const ohneAbschlag = mieterstrom.filter((z) => !mitAbschlag.has(z.id)).length;
  const parts = [
    ...(missing.length ? [missingList(missing)] : []),
    ...(mieterstrom.length === 0 ? ["Keine Mieterstrom-Zähler angelegt."] : []),
    ...(ohneAbschlag ? [`${ohneAbschlag} von ${mieterstrom.length} Mieterstrom-Zählern ohne laufenden Stromvertrag mit Abschlag.`] : []),
  ];
  return parts.length
    ? { ok: false, detail: parts.join(" ") }
    : { ok: true, detail: "Standardkonditionen gesetzt, jeder Mieterstrom-Zähler hat einen Abschlag." };
}

function reststromRule({ projekt: p }: BereitschaftInput): Outcome {
  const missing = [
    ...(filled(p.reststromAnbieter) ? [] : ["Reststromanbieter"]),
    ...(filled(p.reststromTarif) ? [] : ["Reststromtarif"]),
  ];
  return missing.length ? { ok: false, detail: missingList(missing) } : { ok: true, detail: `${p.reststromAnbieter}, ${p.reststromTarif}.` };
}

function netzRule({ projekt: p }: BereitschaftInput): Outcome {
  const missing = [
    ...(filled(p.netzbetreiber) ? [] : ["Netzbetreiber"]),
    ...(p.messstellenbetreiber === null ? ["Messstellenbetreiber"] : []),
    ...(p.startdatum === null ? ["Startdatum"] : []),
  ];
  return missing.length ? { ok: false, detail: missingList(missing) } : { ok: true, detail: "Alle Angaben gesetzt." };
}

function unterschriftRule({ projekt: p }: BereitschaftInput): Outcome {
  return p.unterschriftAuftrag === true
    ? { ok: true, detail: "Auftrag unterschrieben." }
    : { ok: false, detail: "Unterschrift unter dem Auftrag fehlt." };
}

function summenzaehlerRule({ zaehler }: BereitschaftInput): Outcome {
  return zaehler.some((z) => z.art === "summenzaehler")
    ? { ok: true, detail: "Summenzähler vorhanden." }
    : { ok: false, detail: "Kein Summenzähler angelegt." };
}

const NO_WOHNUNGEN: Outcome = { ok: false, detail: "Keine Wohneinheiten angelegt." };

function perWohnung(total: number, missing: number, what: string, okDetail: string): Outcome {
  if (total === 0) return NO_WOHNUNGEN;
  return missing === 0 ? { ok: true, detail: okDetail } : { ok: false, detail: `${missing} von ${total} Wohneinheiten ohne ${what}.` };
}

function wohnungZaehlerRule({ wohnungen, zaehler }: BereitschaftInput): Outcome {
  const numbered = new Set(
    zaehler.filter((z) => z.wohnungId !== null && (filled(z.zaehlernummerAlt) || filled(z.zaehlernummerD4d))).map((z) => z.wohnungId),
  );
  const missing = wohnungen.filter((w) => !numbered.has(w.id)).length;
  return perWohnung(wohnungen.length, missing, "Zähler mit Zählernummer", "Jede Wohneinheit hat einen Zähler mit Zählernummer.");
}

/** The tenant of a running contract on the Wohnung's meter, not anonymised, with name and Rechnungsadresse. */
function wohnungVertragRule({ wohnungen, zaehler, vertraege, belegungen, heute }: BereitschaftInput): Outcome {
  const wohnungOfZaehler = new Map(zaehler.map((z) => [z.id, z.wohnungId]));
  const tenants = new Map(belegungen.map((b) => [b.id, b]));
  const covered = new Set(
    vertraege
      .filter((v) => isActive(v, heute))
      .flatMap((v) => {
        const tenant = v.belegungId ? tenants.get(v.belegungId) : undefined;
        const wohnungId = wohnungOfZaehler.get(v.zaehlerId);
        const complete = tenant && tenant.anonymisiertAt === null && (filled(tenant.vorname) || filled(tenant.nachname)) && filled(tenant.rechnungsadresse);
        return complete && wohnungId ? [wohnungId] : [];
      }),
  );
  const missing = wohnungen.filter((w) => !covered.has(w.id)).length;
  return perWohnung(wohnungen.length, missing, "laufenden Stromvertrag mit Name und Rechnungsadresse", "Jede Wohneinheit hat einen laufenden Stromvertrag.");
}

/** The unique key on (projekt_id, bezeichnung) is exact, so "EG " and "eg" can still both exist (imported data). */
function doppelteWohnungenRule({ wohnungen }: BereitschaftInput): Outcome {
  const byKey = new Map<string, string[]>();
  for (const w of wohnungen) {
    const key = w.bezeichnung.trim().toLowerCase();
    byKey.set(key, [...(byKey.get(key) ?? []), w.bezeichnung.trim()]);
  }
  const duplicates = [...byKey.values()].filter((labels) => labels.length > 1).map((labels) => labels[0]);
  return duplicates.length
    ? { ok: false, detail: `Mehrfach vorhanden: ${duplicates.join(", ")}.` }
    : { ok: true, detail: "Keine doppelten Bezeichnungen." };
}

function meloMaloRule({ zaehler }: BereitschaftInput): Outcome {
  const missing = zaehler.filter((z) => !filled(z.melo) && !filled(z.malo)).length;
  return missing === 0
    ? { ok: true, detail: "Jeder Zähler hat eine MeLo oder MaLo." }
    : { ok: false, detail: `${missing} von ${zaehler.length} Zählern ohne MeLo und MaLo.` };
}

/** Pairs of consecutive invoices of one contract with more than one day between them. */
function countGaps(abrechnungen: AbrechnungFacts[]): number {
  const byVertrag = new Map<string, AbrechnungFacts[]>();
  for (const a of abrechnungen) byVertrag.set(a.stromvertragId, [...(byVertrag.get(a.stromvertragId) ?? []), a]);
  let gaps = 0;
  for (const rows of byVertrag.values()) {
    const sorted = [...rows].sort((a, b) => a.zeitraumVon.localeCompare(b.zeitraumVon));
    for (let i = 1; i < sorted.length; i++) {
      if (dayNumber(sorted[i].zeitraumVon) - dayNumber(sorted[i - 1].zeitraumBis) > 1) gaps++;
    }
  }
  return gaps;
}

function abrechnungsluecken({ vertraege, abrechnungen, heute }: BereitschaftInput): Outcome {
  const billed = new Set(abrechnungen.map((a) => a.stromvertragId));
  const cutoff = monthsBefore(heute, 13);
  const unbilled = vertraege.filter((v) => isActive(v, heute) && v.von !== null && v.von < cutoff && !billed.has(v.id)).length;
  const gaps = countGaps(abrechnungen);
  const parts = [
    ...(unbilled ? [`${unbilled} ${unbilled === 1 ? "Stromvertrag" : "Stromverträge"} seit über 13 Monaten ohne Abrechnung`] : []),
    ...(gaps ? [`${gaps} ${gaps === 1 ? "Lücke" : "Lücken"} zwischen Abrechnungszeiträumen`] : []),
  ];
  return parts.length ? { ok: false, detail: `${parts.join(", ")}.` } : { ok: true, detail: "Keine Lücken gefunden." };
}

/** The fields the admin "Steuerliche Angaben" section edits on the Kunde. */
function steuerRule({ kunde: k }: BereitschaftInput): Outcome {
  if (!k || k.umsatzsteuerpflichtig === null) return { ok: false, detail: "Umsatzsteuerpflicht nicht angegeben." };
  if (k.umsatzsteuerpflichtig && !filled(k.ustId)) return { ok: false, detail: "USt-ID fehlt." };
  return { ok: true, detail: k.umsatzsteuerpflichtig ? "Umsatzsteuerpflichtig, USt-ID gesetzt." : "Nicht umsatzsteuerpflichtig." };
}

const RULES: Record<BereitschaftCheckKey, (input: BereitschaftInput) => Outcome> = {
  vertragsstatus: vertragsstatusRule,
  preise: preiseRule,
  reststrom: reststromRule,
  netz: netzRule,
  unterschrift: unterschriftRule,
  summenzaehler: summenzaehlerRule,
  wohnungZaehler: wohnungZaehlerRule,
  wohnungVertrag: wohnungVertragRule,
  doppelteWohnungen: doppelteWohnungenRule,
  meloMalo: meloMaloRule,
  abrechnungsluecken,
  steuer: steuerRule,
};

function toCheck(key: BereitschaftCheckKey, { ok, detail }: Outcome): BereitschaftCheck {
  const { label, blocker, section } = CHECKS[key];
  return { key, label, section, detail, status: ok ? "ok" : blocker ? "offen" : "warnung" };
}

function summarize(checks: BereitschaftCheck[]): BereitschaftSummary {
  const offeneBlocker = checks.filter((c) => c.status === "offen").length;
  const warnungen = checks.filter((c) => c.status === "warnung").length;
  return { status: offeneBlocker === 0 ? "bereit" : "offen", offeneBlocker, warnungen };
}

/** Pure: reads only the rows it is given. */
export function checkAbrechnungsbereitschaft(input: BereitschaftInput): Abrechnungsbereitschaft {
  const checks = (Object.keys(RULES) as BereitschaftCheckKey[]).map((key) => toCheck(key, RULES[key](input)));
  return { projektId: input.projekt.id, ...summarize(checks), checks };
}

/* ---------------- loading ---------------- */

export interface BereitschaftRows {
  projekte: ProjektFacts[];
  kunden: KundeFacts[];
  wohnungen: WohnungFacts[];
  zaehler: ZaehlerFacts[];
  vertraege: VertragFacts[];
  belegungen: BelegungFacts[];
  abrechnungen: AbrechnungFacts[];
}

function groupBy<T>(rows: T[], keyOf: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

/** Splits rows of many Projekte by Projekt and checks each one. */
export function checkEach(rows: BereitschaftRows, heute: string): Map<string, Abrechnungsbereitschaft> {
  const kunden = new Map(rows.kunden.map((k) => [k.id, k]));
  const projektOfZaehler = new Map(rows.zaehler.map((z) => [z.id, z.projektId]));
  const wohnungen = groupBy(rows.wohnungen, (w) => w.projektId);
  const zaehlerRows = groupBy(rows.zaehler, (z) => z.projektId);
  const vertraege = groupBy(rows.vertraege, (v) => projektOfZaehler.get(v.zaehlerId) ?? "");
  const belegungen = groupBy(rows.belegungen, (b) => projektOfZaehler.get(b.zaehlerId) ?? "");
  const projektOfVertrag = new Map(rows.vertraege.map((v) => [v.id, projektOfZaehler.get(v.zaehlerId) ?? ""]));
  const abrechnungen = groupBy(rows.abrechnungen, (a) => projektOfVertrag.get(a.stromvertragId) ?? "");
  return new Map(
    rows.projekte.map((p) => [
      p.id,
      checkAbrechnungsbereitschaft({
        projekt: p,
        kunde: kunden.get(p.kundeId),
        wohnungen: wohnungen.get(p.id) ?? [],
        zaehler: zaehlerRows.get(p.id) ?? [],
        vertraege: vertraege.get(p.id) ?? [],
        belegungen: belegungen.get(p.id) ?? [],
        abrechnungen: abrechnungen.get(p.id) ?? [],
        heute,
      }),
    ]),
  );
}

/** Seven queries for any number of Projekte, never one round per Projekt. */
export async function loadBereitschaftRows(db: Db, projektIds: string[]): Promise<BereitschaftRows> {
  if (projektIds.length === 0) return { projekte: [], kunden: [], wohnungen: [], zaehler: [], vertraege: [], belegungen: [], abrechnungen: [] };
  const zaehlerInProjekte = inArray(zaehler.projektId, projektIds);
  const [projekte, kunden, wohnungen, zaehlerRows, vertraege, belegungen, abrechnungen] = await Promise.all([
    db.select(projektColumns).from(projekt).where(inArray(projekt.id, projektIds)),
    db.selectDistinct(kundeColumns).from(kunde).innerJoin(projekt, eq(projekt.kundeId, kunde.id)).where(inArray(projekt.id, projektIds)),
    db.select(wohnungColumns).from(wohnung).where(inArray(wohnung.projektId, projektIds)),
    db.select(zaehlerColumns).from(zaehler).where(zaehlerInProjekte),
    db.select(vertragColumns).from(stromvertrag).innerJoin(zaehler, eq(zaehler.id, stromvertrag.zaehlerId)).where(zaehlerInProjekte),
    db.select(belegungColumns).from(belegung).innerJoin(zaehler, eq(zaehler.id, belegung.zaehlerId)).where(zaehlerInProjekte),
    db
      .select(abrechnungColumns)
      .from(abrechnung)
      .innerJoin(stromvertrag, eq(stromvertrag.id, abrechnung.stromvertragId))
      .innerJoin(zaehler, eq(zaehler.id, stromvertrag.zaehlerId))
      .where(zaehlerInProjekte),
  ]);
  return { projekte, kunden, wohnungen, zaehler: zaehlerRows, vertraege, belegungen, abrechnungen };
}

export const today = () => new Date().toISOString().slice(0, 10);

/** The caller has already checked that the Projekt exists (projektAccess). */
export async function getAbrechnungsbereitschaft(db: Db, projektId: string): Promise<Abrechnungsbereitschaft | undefined> {
  return checkEach(await loadBereitschaftRows(db, [projektId]), today()).get(projektId);
}

export const toSummary = ({ status, offeneBlocker, warnungen }: Abrechnungsbereitschaft): BereitschaftSummary => ({ status, offeneBlocker, warnungen });

/** Adds the list badge to each Projekt row. */
export async function withBereitschaft<T extends { id: string }>(db: Db, rows: T[]): Promise<(T & { bereitschaft: BereitschaftSummary })[]> {
  const results = checkEach(await loadBereitschaftRows(db, rows.map((r) => r.id)), today());
  return rows.flatMap((r) => {
    const result = results.get(r.id);
    // A Projekt deleted between the two reads has no result; it drops out like it would on the next load.
    return result ? [{ ...r, bereitschaft: toSummary(result) }] : [];
  });
}
