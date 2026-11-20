import type { Issue } from "./cells";
import { buildDrafts, type Draft, type Drafts, type StromvertragDraft, type WohnungDraft, type ZaehlerDraft } from "./drafts";
import { fillNulls, mergeByKey, mergePairs, norm, normStreet, resolve, type MergeEntry } from "./merge";
import { proposeFlatPairs, type FlatPair } from "./pairing";
import type { SheetRow } from "./sheet";
import { assertAbrechnungen, assertLinks, enforceOneOpenContract, enforceZaehlerRules } from "./validate";

/** A sheet row to mark in red: it repeats another row, or it is a flat of a repeated building that found no partner. */
export interface RepeatedRow {
  tab: string;
  rowNumber: number;
  reason: string;
}

export interface Prepared {
  data: Drafts;
  issues: Issue[];
  merges: MergeEntry[];
  proposedPairs: FlatPair[];
  unpairedFlats: WohnungDraft[];
  removedVertraege: StromvertragDraft[];
  repeated: RepeatedRow[];
}

function assertUniqueRefs(drafts: Draft<unknown>[], table: string) {
  const seen = new Set<string>();
  for (const d of drafts) {
    if (seen.has(d.ref)) throw new Error(`${d.tab} row ${d.rowNumber}: id ${d.ref} is used twice in ${table}`);
    seen.add(d.ref);
  }
}

function assertPairsInSameBuilding(pairs: [string, string][], wohnungen: WohnungDraft[]) {
  const byRef = new Map(wohnungen.map((w) => [w.ref, w]));
  for (const [mainRef, zfRef] of pairs) {
    const main = byRef.get(mainRef);
    const zf = byRef.get(zfRef);
    if (!main || !zf) throw new Error(`flat pair ${mainRef} / ${zfRef}: one of the flats does not exist`);
    if (main.projektRef !== zf.projektRef) throw new Error(`flat pair ${main.tab} row ${main.rowNumber} / ${zf.tab} row ${zf.rowNumber}: not in the same building`);
  }
}

const absorbZaehler = (kept: ZaehlerDraft, other: ZaehlerDraft) => {
  kept.wohnungRef ??= other.wohnungRef;
  return fillNulls(kept.values, other.values);
};

/**
 * Turns both sources into one clean data set: repeated rows are merged (main tabs win, the other row fills empty fields),
 * links are re-pointed to the surviving rows, and values that break a schema rule are cleared and reported.
 * `reviewedPairs` are the flat pairs the human approved; without them the proposed pairs are used (plan step).
 */
export function prepare(rows: SheetRow[], reviewedPairs: [string, string][] | null): Prepared {
  const issues: Issue[] = [];
  const merges: MergeEntry[] = [];
  const d = buildDrafts(rows, issues);
  for (const [table, list] of Object.entries(d) as [string, Draft<unknown>[]][]) assertUniqueRefs(list, table);

  const canon = { projekt: new Map<string, string>(), kunde: new Map<string, string>(), wohnung: new Map<string, string>(), zaehler: new Map<string, string>(), stromvertrag: new Map<string, string>(), abrechnung: new Map<string, string>() };
  const opts = <T extends keyof typeof canon>(table: T, reason: string) => ({ table, reason, log: merges, issues, canon: canon[table] });

  // The town is left out of the key: the two sources sometimes name a district instead of the town.
  const projekte = mergeByKey(
    d.projekte,
    (p) => (p.values.objektStrasse && p.values.objektHausnummer && p.values.objektPlz ? `${normStreet(p.values.objektStrasse)}|${norm(p.values.objektHausnummer)}|${p.values.objektPlz}` : null),
    opts("projekt", "same object address"),
  );

  const kundeOfProjekt = new Map(d.projekte.map((p) => [p.ref, p.kundeRef]));
  const ownerPairs = d.projekte
    .filter((p) => canon.projekt.has(p.ref))
    .map((p): [string, string] => [kundeOfProjekt.get(resolve(canon.projekt, p.ref))!, p.kundeRef]);
  let kunden = mergePairs(d.kunden, ownerPairs, opts("kunde", "owner of the same building"));
  kunden = mergeByKey(kunden, (k) => (k.values.email ? norm(k.values.email) : null), opts("kunde", "same email"));
  for (const p of projekte) p.kundeRef = resolve(canon.kunde, p.kundeRef);

  for (const w of d.wohnungen) w.projektRef = resolve(canon.projekt, w.projektRef);
  let wohnungen = mergeByKey(d.wohnungen, (w) => `${w.projektRef}|${norm(w.values.bezeichnung)}`, opts("wohnung", "same label in the same building"));
  assertLinks(projekte, new Set(kunden.map((k) => k.ref)), wohnungen);

  const repointZaehler = (z: ZaehlerDraft) => {
    z.projektRef = resolve(canon.projekt, z.projektRef);
    z.wohnungRef = z.wohnungRef ? resolve(canon.wohnung, z.wohnungRef) : null;
  };
  d.zaehler.forEach(repointZaehler);

  const mixedBuildings = new Set(wohnungen.filter((w) => w.source === "zf" && wohnungen.some((m) => m.source === "main" && m.projektRef === w.projektRef)).map((w) => w.projektRef));
  const proposedPairs = proposeFlatPairs(wohnungen, d.zaehler);
  const pairs = reviewedPairs ?? proposedPairs.map((p): [string, string] => [p.mainRef, p.zfRef]);
  assertPairsInSameBuilding(pairs, wohnungen);
  wohnungen = mergePairs(wohnungen, pairs, opts("wohnung", "paired flat of the same building"));
  const pairedRefs = new Set(pairs.flat());
  const unpairedFlats = wohnungen.filter((w) => mixedBuildings.has(w.projektRef) && !pairedRefs.has(w.ref) && !merges.some((m) => m.table === "wohnung" && m.keptTab === w.tab && m.keptRow === w.rowNumber));

  d.zaehler.forEach(repointZaehler);
  let zaehler = mergeByKey(d.zaehler, (z) => (z.values.zaehlernummerD4d ? `${z.projektRef}|${norm(z.values.zaehlernummerD4d)}` : null), { ...opts("zaehler", "same D4D meter number"), absorb: absorbZaehler });
  zaehler = mergeByKey(zaehler, (z) => JSON.stringify([z.projektRef, z.wohnungRef, z.values]), opts("zaehler", "identical row"));
  // A flat has one Unterzähler, so two of them on a paired flat are the same meter listed in both sources.
  zaehler = mergeByKey(zaehler, (z) => (z.values.art === "unterzaehler" && z.wohnungRef ? z.wohnungRef : null), { ...opts("zaehler", "Unterzähler of the same flat"), absorb: absorbZaehler });
  enforceZaehlerRules(zaehler, wohnungen, issues);

  for (const s of d.stromvertraege) s.wohnungRef = resolve(canon.wohnung, s.wohnungRef);
  const merged = mergeByKey(d.stromvertraege, (s) => (s.values.nachname ? `${s.wohnungRef}|${norm(s.values.nachname)}|${norm(s.values.vorname)}` : null), opts("stromvertrag", "same tenant in the same flat"));
  const { kept: stromvertraege, removed: removedVertraege } = enforceOneOpenContract(merged, new Set(wohnungen.map((w) => w.ref)), issues);

  for (const a of d.abrechnungen) a.stromvertragRef = resolve(canon.stromvertrag, a.stromvertragRef);
  const abrechnungen = mergeByKey(d.abrechnungen, (a) => norm(a.values.abrechnungsnummer), opts("abrechnung", "same invoice number"));
  assertAbrechnungen(abrechnungen, new Set(stromvertraege.map((s) => s.ref)));

  const repeated: RepeatedRow[] = [
    ...merges.flatMap((m) => [
      { tab: m.keptTab, rowNumber: m.keptRow, reason: `kept, ${m.reason}` },
      { tab: m.mergedTab, rowNumber: m.mergedRow, reason: `merged into ${m.keptTab} row ${m.keptRow}, ${m.reason}` },
    ]),
    ...unpairedFlats.map((w) => ({ tab: w.tab, rowNumber: w.rowNumber, reason: "flat of a repeated building without a partner" })),
    ...removedVertraege.map((s) => ({ tab: s.tab, rowNumber: s.rowNumber, reason: "second open contract in the same flat, not imported" })),
  ];

  return {
    data: { kunden, projekte, wohnungen, zaehler, stromvertraege, abrechnungen },
    issues, merges, proposedPairs, unpairedFlats, removedVertraege, repeated,
  };
}
