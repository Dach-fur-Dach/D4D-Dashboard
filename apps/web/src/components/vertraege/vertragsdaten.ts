import type { Belegung, StandardKonditionen, Stromvertrag, StromvertragStatus, ZaehlerArtKey, ZaehlerDaten } from "@d4d/shared";
import { formatDate, formatDecimal } from "@/lib/utils";

/** One meter with its running tenancy and contract, plus everything that came before. */
export interface ZaehlerZeile {
  zaehler: ZaehlerDaten;
  /** The tenancy without an end date, if any. */
  belegung: Belegung | null;
  /** The contract without an end date, if any. */
  vertrag: Stromvertrag | null;
  /** All tenancies of the meter, newest first. */
  belegungen: Belegung[];
  /** All contracts of the meter, newest first. */
  vertraege: Stromvertrag[];
}

export interface Vertragsdaten {
  belegungen: Belegung[];
  vertraege: Stromvertrag[];
  konditionen: StandardKonditionen;
  zeilen: ZaehlerZeile[];
}

const neuesteZuerst = <T extends { von: string | null }>(a: T, b: T) => (b.von ?? "").localeCompare(a.von ?? "");

export function baueZeilen(zaehler: ZaehlerDaten[], belegungen: Belegung[], vertraege: Stromvertrag[]): ZaehlerZeile[] {
  return [...zaehler]
    .sort((a, b) => a.bezeichnung.localeCompare(b.bezeichnung, "de", { numeric: true }))
    .map((z) => {
      const eigeneBelegungen = belegungen.filter((b) => b.zaehlerId === z.id).sort(neuesteZuerst);
      const eigeneVertraege = vertraege.filter((v) => v.zaehlerId === z.id).sort(neuesteZuerst);
      return {
        zaehler: z,
        belegung: eigeneBelegungen.find((b) => !b.bis) ?? null,
        vertrag: eigeneVertraege.find((v) => !v.bis) ?? null,
        belegungen: eigeneBelegungen,
        vertraege: eigeneVertraege,
      };
    });
}

export const vertragStatus = (z: ZaehlerZeile): StromvertragStatus => z.vertrag?.status ?? "nicht_erstellt";

export function zaehleStatus(zeilen: ZaehlerZeile[]): Record<StromvertragStatus, number> {
  const anzahl: Record<StromvertragStatus, number> = { unterschrieben: 0, wartet_auf_unterschrift: 0, nicht_erstellt: 0 };
  for (const z of zeilen) anzahl[vertragStatus(z)] += 1;
  return anzahl;
}

/** Meters that serve the building, not a flat: their counterparty is the owner by default. */
const GEBAEUDE_ARTEN: ReadonlySet<ZaehlerArtKey> = new Set(["allgemeinstrom", "waermepumpe", "pv_erzeugung", "summenzaehler"]);

/** Whether a new contract for this meter is with a tenant. A running contract decides; otherwise the tenancy or the meter kind. */
export function hatMieter(z: ZaehlerZeile): boolean {
  if (z.vertrag) return z.vertrag.belegungId !== null;
  if (z.belegung) return true;
  return !(z.zaehler.art && GEBAEUDE_ARTEN.has(z.zaehler.art));
}

export function mieterName(b: Pick<Belegung, "vorname" | "nachname" | "anonymisiert"> | null | undefined): string {
  if (!b) return "";
  if (b.anonymisiert) return "Anonymisiert";
  return [b.vorname, b.nachname].filter(Boolean).join(" ") || "Name fehlt";
}

/** Prices are stored in EUR per kWh and shown in ct per kWh. Rounded so float noise never reaches a field. */
export const zuCent = (eur: number | null): number | null => (eur === null ? null : Math.round(eur * 1_000_000) / 10_000);
export const zuEuro = (cent: number | null): number | null => (cent === null ? null : Math.round(cent * 10_000) / 1_000_000);

export const formatEuro = (n: number | null) => (n === null ? "–" : `${formatDecimal(n)} €`);
export const formatCent = (eur: number | null) => {
  const ct = zuCent(eur);
  return ct === null ? "–" : `${formatDecimal(ct)} ct/kWh`;
};
export const formatKwh = (n: number | null) => (n === null ? "–" : `${n.toLocaleString("de-DE")} kWh`);

export function formatLaufzeit(von: string | null, bis: string | null): string {
  if (!von && !bis) return "Noch offen";
  return `${von ? formatDate(von) : "offen"} bis ${bis ? formatDate(bis) : "heute"}`;
}

/** What "Für alle laufenden Verträge übernehmen" changed. */
export function uebernommenText(r: { aktualisiert: number } | undefined) {
  if (!r) return "Sie gelten für alle Verträge, die ab jetzt angelegt werden.";
  if (r.aktualisiert === 0) return "Alle laufenden Verträge hatten diese Preise schon.";
  return r.aktualisiert === 1 ? "Ein laufender Vertrag wurde angepasst." : `${r.aktualisiert} laufende Verträge wurden angepasst.`;
}
