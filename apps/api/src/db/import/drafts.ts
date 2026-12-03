import type { abrechnung, kunde, wohnung } from "../schema";
import { cellReader, type Issue } from "./cells";
import { MESSSTELLENBETREIBER, SERVICE_MODELL, STROMPREISMODELL, VERTRAGSSTATUS, ZAEHLER_ART, ZAEHLER_BAUART } from "./mappings";
import type { projekt0004 as projekt, stromvertrag0004 as stromvertrag, zaehler0004 as zaehler } from "./schema-0004";
import { tabName, type SheetRow, type Source, type Table } from "./sheet";

/** The import targets the schema of migration 0004 (see schema-0004.ts); 0005 moves its rows. */
type Generated = "id" | "createdAt" | "updatedAt";
export type KundeValues = Omit<typeof kunde.$inferInsert, Generated | "userId">;
export type ProjektValues = Omit<typeof projekt.$inferInsert, Generated | "kundeId">;
export type WohnungValues = Omit<typeof wohnung.$inferInsert, Generated | "projektId">;
export type ZaehlerValues = Omit<typeof zaehler.$inferInsert, Generated | "projektId" | "wohnungId">;
export type StromvertragValues = Omit<typeof stromvertrag.$inferInsert, Generated | "wohnungId" | "anonymisiertAt">;
export type AbrechnungValues = Omit<typeof abrechnung.$inferInsert, "id" | "createdAt" | "stromvertragId">;

/** One sheet row on its way into the database. `ref` is the sheet's own id, used only to resolve links between tabs. */
export interface Draft<V> {
  ref: string;
  source: Source;
  tab: string;
  rowNumber: number;
  values: V;
}
export type KundeDraft = Draft<KundeValues>;
export type ProjektDraft = Draft<ProjektValues> & { kundeRef: string };
export type WohnungDraft = Draft<WohnungValues> & { projektRef: string };
export type ZaehlerDraft = Draft<ZaehlerValues> & { projektRef: string; wohnungRef: string | null };
export type StromvertragDraft = Draft<StromvertragValues> & { wohnungRef: string };
export type AbrechnungDraft = Draft<AbrechnungValues> & { stromvertragRef: string };

export interface Drafts {
  kunden: KundeDraft[];
  projekte: ProjektDraft[];
  wohnungen: WohnungDraft[];
  zaehler: ZaehlerDraft[];
  stromvertraege: StromvertragDraft[];
  abrechnungen: AbrechnungDraft[];
}

const USTID = /^DE[0-9]{9}$/;

function base(row: SheetRow) {
  const ref = (row.cells.id ?? "").trim();
  if (!ref) throw new Error(`${tabName(row.source, row.table)} row ${row.rowNumber}: id is empty`);
  return { ref, source: row.source, tab: tabName(row.source, row.table), rowNumber: row.rowNumber };
}

function toKunde(row: SheetRow, issues: Issue[]): KundeDraft {
  const c = cellReader(row, issues);
  const ustId = c.text("ust_id");
  let umsatzsteuerpflichtig = c.bool("umsatzsteuerpflichtig");
  if (umsatzsteuerpflichtig === true && !USTID.test((ustId ?? "").replace(/ /g, ""))) {
    umsatzsteuerpflichtig = c.drop("umsatzsteuerpflichtig", "USt-pflichtig without a valid USt-ID");
  }
  return {
    ...base(row),
    values: {
      vorname: c.text("vorname"), nachname: c.text("nachname"), firma: c.text("firma"), email: c.email("email"),
      telefon: c.text("telefon"), rechnungsStrasse: c.text("rechnungs_strasse"), rechnungsHausnummer: c.text("rechnungs_hausnummer"),
      rechnungsPlz: c.plz("rechnungs_plz"), rechnungsOrt: c.text("rechnungs_ort"), umsatzsteuerpflichtig, ustId,
    },
  };
}

function toProjekt(row: SheetRow, issues: Issue[]): ProjektDraft {
  const c = cellReader(row, issues);
  return {
    ...base(row),
    kundeRef: c.required("kunde_id"),
    values: {
      projektname: c.text("projektname"), objektStrasse: c.text("objekt_strasse"), objektHausnummer: c.text("objekt_hausnummer"),
      objektPlz: c.plz("objekt_plz"), objektOrt: c.text("objekt_ort"),
      vertragsstatus: c.mapped("vertragsstatus", VERTRAGSSTATUS), strompreismodell: c.mapped("strompreismodell", STROMPREISMODELL),
      serviceModell: c.mapped("service_modell", SERVICE_MODELL),
      grundgebuehrDefault: c.num("grundgebuehr_default", { min: 0 }), pvArbeitspreisDefault: c.eurPerKwh("pv_arbeitspreis_default"),
      reststrompreisDefault: c.eurPerKwh("reststrompreis_default"), abschlagDefault: c.num("abschlag_default", { min: 0 }),
      oekostrom: c.bool("oekostrom"), reststromAnbieter: c.text("reststrom_anbieter"), reststromTarif: c.text("reststrom_tarif"),
      startdatum: c.date("startdatum"), unterschriftAuftrag: c.bool("unterschrift_auftrag"), netzbetreiber: c.text("netzbetreiber"),
      messstellenbetreiber: c.mapped("messstellenbetreiber", MESSSTELLENBETREIBER), gatewayTyp: c.text("gateway_typ"),
      gatewaySeriennummer: c.text("gateway_seriennummer"), kundeNotiz: c.text("kunde_notiz", 2000),
    },
  };
}

function toWohnung(row: SheetRow, issues: Issue[]): WohnungDraft {
  const c = cellReader(row, issues);
  return { ...base(row), projektRef: c.required("projekt_id"), values: { bezeichnung: c.required("bezeichnung") } };
}

function toZaehler(row: SheetRow, issues: Issue[]): ZaehlerDraft {
  const c = cellReader(row, issues);
  return {
    ...base(row),
    projektRef: c.required("projekt_id"),
    wohnungRef: c.text("wohnung_id"),
    values: {
      art: c.mapped("art", ZAEHLER_ART), bauart: c.mapped("bauart", ZAEHLER_BAUART), zaehlernummerAlt: c.text("zaehlernummer_alt"),
      zaehlernummerD4d: c.text("zaehlernummer_d4d"), einbaudatum: c.date("einbaudatum"), lageZaehlerschrank: c.text("lage_zaehlerschrank"),
      melo: c.melo("melo"), malo: c.malo("malo"),
    },
  };
}

function toStromvertrag(row: SheetRow, issues: Issue[]): StromvertragDraft {
  const c = cellReader(row, issues);
  const startdatum = c.date("startdatum");
  let enddatum = c.date("enddatum");
  if (enddatum && (!startdatum || enddatum < startdatum)) enddatum = c.drop("enddatum", "end without a start or before the start");
  return {
    ...base(row),
    wohnungRef: c.required("wohnung_id"),
    values: {
      vorname: c.text("vorname"), nachname: c.text("nachname"), rechnungsadresse: c.text("rechnungsadresse"),
      serviceModell: c.mapped("service_modell", SERVICE_MODELL), startdatum, enddatum,
      grundgebuehr: c.num("grundgebuehr", { min: 0 }), pvArbeitspreis: c.eurPerKwh("pv_arbeitspreis"),
      reststrompreis: c.eurPerKwh("reststrompreis"), monatlicherAbschlag: c.num("monatlicher_abschlag", { min: 0 }),
    },
  };
}

/** Readings and the result are required; the derived values are kept only when they agree with the readings. */
function toAbrechnung(row: SheetRow, issues: Issue[]): AbrechnungDraft {
  const c = cellReader(row, issues);
  const requiredNum = (column: string, min?: number) => {
    const n = c.num(column, { min });
    if (n === null) throw new Error(`${tabName(row.source, row.table)} row ${row.rowNumber}: ${column} is required`);
    return n;
  };
  const requiredDate = (column: string) => {
    const d = c.date(column);
    if (d === null) throw new Error(`${tabName(row.source, row.table)} row ${row.rowNumber}: ${column} is required`);
    return d;
  };
  const zeitraumVon = requiredDate("zeitraum_von");
  const zeitraumBis = requiredDate("zeitraum_bis");
  if (zeitraumBis <= zeitraumVon) throw new Error(`${tabName(row.source, row.table)} row ${row.rowNumber}: zeitraum_bis is not after zeitraum_von`);
  const anfang = requiredNum("anfangszaehlerstand", 0);
  const ende = requiredNum("endzaehlerstand", anfang);
  let gesamt = c.num("verbrauch_gesamt_kwh", { min: 0 });
  if (gesamt !== null && Math.abs(gesamt - (ende - anfang)) > 0.0005) gesamt = c.drop("verbrauch_gesamt_kwh", "not end reading minus start reading");
  let pv = c.num("pv_anteil_kwh", { min: 0 });
  let netz = c.num("netzanteil_kwh", { min: 0 });
  if (pv !== null && netz !== null && gesamt !== null && Math.abs(pv + netz - gesamt) > 0.0005) {
    pv = c.drop("pv_anteil_kwh", "PV share plus grid share is not the total");
    netz = c.drop("netzanteil_kwh", "PV share plus grid share is not the total");
  }
  return {
    ...base(row),
    stromvertragRef: c.required("stromvertrag_id"),
    values: {
      abrechnungsnummer: c.required("abrechnungsnummer"), zeitraumVon, zeitraumBis,
      anfangszaehlerstand: anfang, endzaehlerstand: ende, verbrauchGesamtKwh: gesamt,
      verbrauchHochgerechnetKwh: requiredNum("verbrauch_hochgerechnet_kwh", 0), pvAnteilKwh: pv, netzanteilKwh: netz,
      autarkieQuote: c.num("autarkie_quote", { min: 0, max: 100 }), gutschriftNachzahlung: requiredNum("gutschrift_nachzahlung"),
      neuerAbschlag: c.num("neuer_abschlag", { min: 0 }),
    },
  };
}

const BUILDERS = {
  kunde: toKunde, projekt: toProjekt, wohnung: toWohnung, zaehler: toZaehler, stromvertrag: toStromvertrag, abrechnung: toAbrechnung,
} satisfies Record<Table, (row: SheetRow, issues: Issue[]) => Draft<unknown>>;

export function buildDrafts(rows: SheetRow[], issues: Issue[]): Drafts {
  const of = <T extends Table>(table: T) => rows.filter((r) => r.table === table).map((r) => BUILDERS[table](r, issues) as ReturnType<(typeof BUILDERS)[T]>);
  return {
    kunden: of("kunde"), projekte: of("projekt"), wohnungen: of("wohnung"),
    zaehler: of("zaehler"), stromvertraege: of("stromvertrag"), abrechnungen: of("abrechnung"),
  };
}
