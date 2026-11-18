import type { WohnungDraft, ZaehlerDraft } from "./drafts";
import { norm } from "./merge";

/** A proposed match between a flat from the main tabs and one from the ZF_ tabs of the same building. */
export interface FlatPair {
  projektRef: string;
  mainRef: string;
  zfRef: string;
  score: number;
  why: string;
}

interface FlatFeatures {
  /** Label without "Wohnung", bracketed tenant names and punctuation: "Eingang RE. EG. RE. (Muster)" becomes "eingangreegre". */
  label: string;
  number: string | null;
  floor: string | null;
  side: string | null;
  meters: Set<string>;
  names: Set<string>;
}

const NOT_A_NAME = new Set([
  "wohnung", "whg", "leerstand", "haus", "links", "rechts", "mitte", "und", "zimmer", "oben", "unten", "obere", "untere", "mittlere",
  "erdgeschoss", "dachgeschoss", "obergeschoss", "allgemeinstrom", "eingang", "stock", "mieter", "familie", "fam",
]);

function floorOf(label: string): string | null {
  const numbered = /(\d)\s*\.?\s*og\b/.exec(label);
  if (numbered) return `${numbered[1]}og`;
  return /\b(eg|dg|ug|kg|og)\b/.exec(label)?.[1] ?? null;
}

function features(label: string, meterNumbers: string[]): FlatFeatures {
  const l = norm(label);
  const meters = new Set([...meterNumbers.map(norm), ...(l.match(/\b[0-9a-z]*\d{7,}\b/g) ?? [])]);
  const names = new Set((l.match(/[a-zäöüß]{3,}/g) ?? []).filter((w) => !NOT_A_NAME.has(w) && !meters.has(w)));
  const number = /\b(?:we|wohnung|whg|nr)\.?\s*(\d{1,3})\b/.exec(l)?.[1];
  return {
    label: l.replace(/\([^)]*\)/g, "").replace(/\b(wohnung|whg)\b/g, "").replace(/[^a-z0-9äöüß]/g, ""),
    number: number === undefined ? null : String(Number(number)),
    floor: floorOf(l),
    side: /\b(links|rechts|mitte)\b/.exec(l)?.[1] ?? null,
    meters,
    names,
  };
}

/** Strong signals (shared meter number, same label, shared tenant name) outweigh weak ones (floor, side). */
function score(a: FlatFeatures, b: FlatFeatures): { score: number; why: string[] } {
  const why: string[] = [];
  let total = 0;
  const add = (points: number, reason: string) => {
    total += points;
    why.push(reason);
  };
  if ([...a.meters].some((m) => b.meters.has(m))) add(100, "same meter number");
  if (a.label === b.label) add(100, "same label");
  if (a.number && a.number === b.number) add(40, `flat number ${a.number}`);
  if ([...a.names].some((n) => b.names.has(n))) add(45, "same name");
  if (a.floor && a.floor === b.floor) add(15, `floor ${a.floor}`);
  if (a.side && a.side === b.side) add(10, a.side);
  return { score: total, why };
}

const MIN_SCORE = 40;

/** Pairs flats of buildings that came from both sources, best score first, each flat at most once. */
export function proposeFlatPairs(wohnungen: WohnungDraft[], zaehler: ZaehlerDraft[]): FlatPair[] {
  const metersByFlat = new Map<string, string[]>();
  for (const z of zaehler) {
    if (!z.wohnungRef || !z.values.zaehlernummerD4d) continue;
    metersByFlat.set(z.wohnungRef, [...(metersByFlat.get(z.wohnungRef) ?? []), z.values.zaehlernummerD4d]);
  }
  const featuresOf = (w: WohnungDraft) => features(w.values.bezeichnung, metersByFlat.get(w.ref) ?? []);

  const candidates: FlatPair[] = [];
  for (const projektRef of new Set(wohnungen.map((w) => w.projektRef))) {
    const flats = wohnungen.filter((w) => w.projektRef === projektRef);
    const main = flats.filter((w) => w.source === "main");
    const zf = flats.filter((w) => w.source === "zf");
    for (const m of main) {
      for (const z of zf) {
        const s = score(featuresOf(m), featuresOf(z));
        if (s.score >= MIN_SCORE) candidates.push({ projektRef, mainRef: m.ref, zfRef: z.ref, score: s.score, why: s.why.join(", ") });
      }
    }
  }

  const taken = new Set<string>();
  return candidates
    .sort((a, b) => b.score - a.score)
    .filter((p) => {
      if (taken.has(p.mainRef) || taken.has(p.zfRef)) return false;
      taken.add(p.mainRef);
      taken.add(p.zfRef);
      return true;
    });
}
