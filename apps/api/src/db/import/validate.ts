import type { Issue } from "./cells";
import type { AbrechnungDraft, Draft, ProjektDraft, StromvertragDraft, WohnungDraft, ZaehlerDraft } from "./drafts";
import { norm } from "./merge";

const NUMMER = /^AR-[0-9]{4}-[A-Za-zÄÖÜäöü]{3}-[0-9]{4}-[0-9]{3}$/;

const issueFor = (d: Draft<unknown>, column: string, value: string | null, reason: string): Issue => ({
  tab: d.tab, rowNumber: d.rowNumber, column, value: value ?? "", reason,
});

function fail(d: Draft<unknown>, message: string): never {
  throw new Error(`${d.tab} row ${d.rowNumber}: ${message}`);
}

export function assertLinks(projekte: ProjektDraft[], kundeRefs: Set<string>, wohnungen: WohnungDraft[]) {
  const projektRefs = new Set(projekte.map((p) => p.ref));
  for (const p of projekte) if (!kundeRefs.has(p.kundeRef)) fail(p, `kunde_id ${p.kundeRef} does not exist`);
  for (const w of wohnungen) if (!projektRefs.has(w.projektRef)) fail(w, `projekt_id ${w.projektRef} does not exist`);
}

/** Keeps the first value of a unique column and drops later repeats. */
function dropRepeats(zaehler: ZaehlerDraft[], keyOf: (z: ZaehlerDraft) => string | null, column: string, clear: (z: ZaehlerDraft) => void, issues: Issue[]) {
  const seen = new Set<string>();
  for (const z of zaehler) {
    const key = keyOf(z);
    if (key === null) continue;
    if (seen.has(key)) {
      issues.push(issueFor(z, column, key.split("|").pop() ?? key, "already used by another meter"));
      clear(z);
    } else seen.add(key);
  }
}

/**
 * Applies the meter rules of the schema by clearing the value that breaks them, so the row still imports:
 * the flat must be in the meter's building, only an Unterzähler hangs on a flat (one per flat), numbers and MeLo are unique.
 */
export function enforceZaehlerRules(zaehler: ZaehlerDraft[], wohnungen: WohnungDraft[], issues: Issue[]) {
  const projektOfFlat = new Map(wohnungen.map((w) => [w.ref, w.projektRef]));
  const unterzaehlerFlats = new Set<string>();
  for (const z of zaehler) {
    if (z.wohnungRef && projektOfFlat.get(z.wohnungRef) !== z.projektRef) {
      issues.push(issueFor(z, "wohnung_id", z.wohnungRef, "flat is missing or in another building"));
      z.wohnungRef = null;
    }
    const art = z.values.art;
    if (art === "unterzaehler" && !z.wohnungRef) {
      issues.push(issueFor(z, "art", art, "Unterzähler without a flat"));
      z.values.art = null;
    } else if (art && art !== "unterzaehler" && z.wohnungRef) {
      issues.push(issueFor(z, "art", art, "building meter attached to a flat"));
      z.values.art = null;
    } else if (art === "unterzaehler" && z.wohnungRef) {
      if (unterzaehlerFlats.has(z.wohnungRef)) {
        issues.push(issueFor(z, "art", art, "second Unterzähler in the same flat"));
        z.values.art = null;
      } else unterzaehlerFlats.add(z.wohnungRef);
    }
  }
  dropRepeats(zaehler, (z) => (z.values.zaehlernummerD4d ? norm(z.values.zaehlernummerD4d) : null), "zaehlernummer_d4d", (z) => (z.values.zaehlernummerD4d = null), issues);
  dropRepeats(zaehler, (z) => (z.values.zaehlernummerAlt ? `${z.projektRef}|${norm(z.values.zaehlernummerAlt)}` : null), "zaehlernummer_alt", (z) => (z.values.zaehlernummerAlt = null), issues);
  dropRepeats(zaehler, (z) => z.values.melo ?? null, "melo", (z) => (z.values.melo = null), issues);
}

/** A flat holds one open contract. A second one cannot be stored, so the whole row is left out and reported. */
export function enforceOneOpenContract(vertraege: StromvertragDraft[], wohnungRefs: Set<string>, issues: Issue[]) {
  const open = new Set<string>();
  const removed: StromvertragDraft[] = [];
  const kept = vertraege.filter((s) => {
    if (!wohnungRefs.has(s.wohnungRef)) fail(s, `wohnung_id ${s.wohnungRef} does not exist`);
    if (s.values.enddatum) return true;
    if (!open.has(s.wohnungRef)) {
      open.add(s.wohnungRef);
      return true;
    }
    issues.push(issueFor(s, "(whole row)", s.values.nachname ?? null, "second open contract in the same flat, not imported"));
    removed.push(s);
    return false;
  });
  return { kept, removed };
}

export function assertAbrechnungen(abrechnungen: AbrechnungDraft[], vertragRefs: Set<string>) {
  for (const a of abrechnungen) {
    if (!vertragRefs.has(a.stromvertragRef)) fail(a, `stromvertrag_id ${a.stromvertragRef} does not exist or was not imported`);
    if (!NUMMER.test(a.values.abrechnungsnummer)) fail(a, `abrechnungsnummer ${a.values.abrechnungsnummer} does not match AR-YYYY-XXX-ZZZZ-NNN`);
  }
}
