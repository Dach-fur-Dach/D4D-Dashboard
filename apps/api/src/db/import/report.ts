import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseCsv, toCsv } from "./csv";
import type { Prepared } from "./pipeline";

export const FLAT_PAIRS_FILE = "flat-pairs.csv";
const FLAT_PAIR_HEADER = ["building", "main_row", "main_bezeichnung", "zf_row", "zf_bezeichnung", "score", "why", "main_id", "zf_id"];

/** Proposed pairs plus every unpaired flat of a repeated building, so the reviewer can add pairs by hand. */
function flatPairRows(p: Prepared): (string | number | null)[][] {
  const flats = new Map(p.data.wohnungen.map((w) => [w.ref, w]));
  const building = (ref: string) => p.data.projekte.find((x) => x.ref === ref)?.values.projektname ?? ref;
  const rows: (string | number | null)[][] = p.proposedPairs.map((pair) => {
    const main = flats.get(pair.mainRef);
    return [building(pair.projektRef), main?.rowNumber ?? null, main?.values.bezeichnung ?? null, null, null, pair.score, pair.why, pair.mainRef, pair.zfRef];
  });
  for (const w of p.unpairedFlats) {
    const isMain = w.source === "main";
    rows.push([building(w.projektRef), isMain ? w.rowNumber : null, isMain ? w.values.bezeichnung : null, isMain ? null : w.rowNumber, isMain ? null : w.values.bezeichnung, null, "no partner found", isMain ? w.ref : null, isMain ? null : w.ref]);
  }
  return rows;
}

/** Pairs are read only from rows that carry both ids; one-sided rows are information for the reviewer. */
export function readFlatPairs(reviewDir: string): [string, string][] | null {
  const file = join(reviewDir, FLAT_PAIRS_FILE);
  if (!existsSync(file)) return null;
  const [header, ...rows] = parseCsv(readFileSync(file, "utf8"));
  const mainIdx = header.indexOf("main_id");
  const zfIdx = header.indexOf("zf_id");
  if (mainIdx < 0 || zfIdx < 0) throw new Error(`${file}: columns main_id and zf_id are required`);
  return rows.map((r): [string, string] => [(r[mainIdx] ?? "").trim(), (r[zfIdx] ?? "").trim()]).filter(([m, z]) => m && z);
}

/** The ZF_ label of a proposed pair is filled in here because the ZF_ flat is merged away and no longer in the data. */
export function writeFlatPairs(reviewDir: string, p: Prepared, zfLabels: Map<string, { rowNumber: number; bezeichnung: string }>) {
  const rows = flatPairRows(p).map((r) => {
    const zf = r[8] ? zfLabels.get(String(r[8])) : undefined;
    return zf && r[3] === null ? [r[0], r[1], r[2], zf.rowNumber, zf.bezeichnung, ...r.slice(5)] : r;
  });
  writeFileSync(join(reviewDir, FLAT_PAIRS_FILE), toCsv([FLAT_PAIR_HEADER, ...rows]));
}

export function writeReports(reviewDir: string, p: Prepared) {
  writeFileSync(
    join(reviewDir, "merged-rows.csv"),
    toCsv([["table", "kept_tab", "kept_row", "merged_tab", "merged_row", "reason"], ...p.merges.map((m) => [m.table, m.keptTab, m.keptRow, m.mergedTab, m.mergedRow, m.reason])]),
  );
  writeFileSync(
    join(reviewDir, "dropped-values.csv"),
    toCsv([["tab", "row", "column", "value", "reason"], ...p.issues.map((i) => [i.tab, i.rowNumber, i.column, i.value, i.reason])]),
  );
  const repeated = new Map<string, { tab: string; rowNumber: number; reasons: Set<string> }>();
  for (const r of p.repeated) {
    const key = `${r.tab}|${r.rowNumber}`;
    const entry = repeated.get(key) ?? { tab: r.tab, rowNumber: r.rowNumber, reasons: new Set<string>() };
    entry.reasons.add(r.reason);
    repeated.set(key, entry);
  }
  writeFileSync(
    join(reviewDir, "repeated-rows.csv"),
    toCsv([["tab", "row", "reason"], ...[...repeated.values()].map((r) => [r.tab, r.rowNumber, [...r.reasons].join("; ")])]),
  );
}
