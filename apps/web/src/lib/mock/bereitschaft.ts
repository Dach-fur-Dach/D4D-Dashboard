import {
  BEREITSCHAFT_CHECKS,
  BEREITSCHAFT_CHECK_KEYS,
  VERTRAGSSTATUS_LABEL,
  isPortalUnlocked,
  summarizeBereitschaft,
  type Abrechnungsbereitschaft,
  type BereitschaftCheck,
  type BereitschaftCheckKey,
  type Projekt,
} from "@d4d/shared";
import type { MockProjekt } from "./seed";

/**
 * DEMO ONLY. The mock's version of the API check (apps/api/src/services/abrechnungsbereitschaft.ts), reduced to what the
 * mock Projekt holds: one Mieter stands for one Wohnung, and fields the mock does not model count as fulfilled.
 */

type Outcome = { ok: boolean; detail: string };
const NOT_MODELLED: Outcome = { ok: true, detail: "Im Demo-Modus nicht erfasst." };
const missing = (labels: string[]): Outcome => (labels.length ? { ok: false, detail: `Fehlt: ${labels.join(", ")}.` } : { ok: true, detail: "Alle Angaben gesetzt." });

function perWohnung(p: Projekt, isFine: (m: Projekt["mieter"][number]) => boolean, what: string): Outcome {
  if (p.mieter.length === 0) return { ok: false, detail: "Keine Wohneinheiten angelegt." };
  const open = p.mieter.filter((m) => !isFine(m)).length;
  return open === 0 ? { ok: true, detail: "Alle Wohneinheiten vollständig." } : { ok: false, detail: `${open} von ${p.mieter.length} Wohneinheiten ohne ${what}.` };
}

function duplicates(p: Projekt): Outcome {
  const byKey = new Map<string, string[]>();
  for (const m of p.mieter) {
    const key = m.wohnung.trim().toLowerCase();
    byKey.set(key, [...(byKey.get(key) ?? []), m.wohnung.trim()]);
  }
  const labels = [...byKey.values()].filter((group) => group.length > 1).map((group) => group[0]);
  return labels.length ? { ok: false, detail: `Mehrfach vorhanden: ${labels.join(", ")}.` } : { ok: true, detail: "Keine doppelten Bezeichnungen." };
}

const RULES: Record<BereitschaftCheckKey, (p: MockProjekt) => Outcome> = {
  vertragsstatus: (p) =>
    p.vertragsstatus && isPortalUnlocked(p.vertragsstatus)
      ? { ok: true, detail: `Status „${VERTRAGSSTATUS_LABEL[p.vertragsstatus]}“.` }
      : { ok: false, detail: "Nötig ist mindestens „Kundenportal“." },
  preise: (p) =>
    missing([
      ...(p.preise.grundgebuehr === null ? ["Grundgebühr"] : []),
      ...(p.preise.arbeitspreisPv === null ? ["PV-Arbeitspreis"] : []),
      ...(p.preise.arbeitspreisReststrom === null ? ["Reststrompreis"] : []),
    ]),
  reststrom: ({ netzdaten: n }) =>
    missing([...(n?.reststromAnbieter ? [] : ["Reststromanbieter"]), ...(n?.reststromTarif ? [] : ["Reststromtarif"])]),
  netz: ({ netzdaten: n }) =>
    missing([...(n?.netzbetreiber ? [] : ["Netzbetreiber"]), ...(n?.messstellenbetreiber ? [] : ["Messstellenbetreiber"]), ...(n?.startdatum ? [] : ["Startdatum"])]),
  unterschrift: ({ netzdaten: n }) =>
    n?.unterschriftAuftrag ? { ok: true, detail: "Auftrag unterschrieben." } : { ok: false, detail: "Unterschrift unter dem Auftrag fehlt." },
  summenzaehler: (p) =>
    p.weitereZaehler.some((z) => z.art === "Summenzähler") ? { ok: true, detail: "Summenzähler vorhanden." } : { ok: false, detail: "Kein Summenzähler angelegt." },
  wohnungZaehler: (p) => perWohnung(p, (m) => Boolean(m.zaehler.nummerAlt || m.zaehler.nummerNeu), "Zähler mit Zählernummer"),
  wohnungVertrag: (p) => perWohnung(p, (m) => Boolean((m.vorname || m.name) && m.rechnungsadresse.trim()), "Stromvertrag mit Name und Rechnungsadresse"),
  doppelteWohnungen: duplicates,
  meloMalo: () => NOT_MODELLED,
  abrechnungsluecken: () => NOT_MODELLED,
  steuer: ({ steuer: s }) =>
    s.umsatzsteuerpflichtig === null
      ? { ok: false, detail: "Umsatzsteuerpflicht nicht angegeben." }
      : s.umsatzsteuerpflichtig && !s.ustId.trim()
        ? { ok: false, detail: "USt-ID fehlt." }
        : { ok: true, detail: "Angaben vollständig." },
};

export function mockBereitschaft(p: MockProjekt): Abrechnungsbereitschaft {
  const checks: BereitschaftCheck[] = BEREITSCHAFT_CHECK_KEYS.map((key) => {
    const { label, blocker, section } = BEREITSCHAFT_CHECKS[key];
    const { ok, detail } = RULES[key](p);
    return { key, label, section, detail, status: ok ? "ok" : blocker ? "offen" : "warnung" };
  });
  return { projektId: p.id, ...summarizeBereitschaft(checks), checks };
}
