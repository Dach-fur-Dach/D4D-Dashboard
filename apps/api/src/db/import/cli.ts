import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { prepare } from "./pipeline";
import { FLAT_PAIRS_FILE, readFlatPairs, writeFlatPairs, writeReports } from "./report";
import { readSheet } from "./sheet";
import { renderImportSql } from "./sql";

const USAGE = `Usage (from apps/api):
  npx tsx src/db/import/cli.ts plan <csv-dir> <review-dir>   merge repeats, propose flat pairs, write review files
  npx tsx src/db/import/cli.ts sql  <csv-dir> <review-dir>   write import.sql for the Supabase SQL Editor from the reviewed flat pairs

<csv-dir> holds one CSV per sheet tab (kunde.csv, ZF_kunde.csv, ...). Both directories hold real customer data and must be outside the repository.`;

const REPO_ROOT = resolve(import.meta.dirname, "../../../../..");

/** Resolves symlinks of the nearest existing ancestor, and lower-cases on macOS where the file system ignores case. */
function canonicalPath(path: string) {
  let existing = resolve(path);
  const missing: string[] = [];
  while (!existsSync(existing)) {
    missing.unshift(basename(existing));
    existing = dirname(existing);
  }
  const real = join(realpathSync(existing), ...missing);
  return process.platform === "darwin" ? real.toLowerCase() : real;
}

function assertOutsideRepo(dir: string) {
  const rel = relative(canonicalPath(REPO_ROOT), canonicalPath(dir));
  const outside = rel === ".." || rel.startsWith(`..${sep}`);
  if (!outside) throw new Error(`${dir} is inside the repository. Use a directory outside it: the files contain customer data.`);
}

function main() {
  const [command, csvDir, reviewDir] = process.argv.slice(2);
  if (!["plan", "sql"].includes(command) || !csvDir || !reviewDir) {
    console.error(USAGE);
    process.exit(1);
  }
  assertOutsideRepo(csvDir);
  assertOutsideRepo(reviewDir);
  mkdirSync(reviewDir, { recursive: true });

  const reviewed = readFlatPairs(reviewDir);
  if (command === "sql" && reviewed === null) throw new Error(`${join(reviewDir, FLAT_PAIRS_FILE)} is missing. Run plan first and review it.`);

  const rows = readSheet(csvDir);
  const zfLabels = new Map(rows.filter((r) => r.table === "wohnung" && r.source === "zf").map((r) => [r.cells.id.trim(), { rowNumber: r.rowNumber, bezeichnung: r.cells.bezeichnung.trim() }]));
  const prepared = prepare(rows, reviewed);

  writeReports(reviewDir, prepared);
  if (!existsSync(join(reviewDir, FLAT_PAIRS_FILE))) writeFlatPairs(reviewDir, prepared, zfLabels);
  if (command === "sql") writeFileSync(join(reviewDir, "import.sql"), renderImportSql(prepared.data, new Date()));

  const d = prepared.data;
  console.log(`sheet rows: ${rows.length}
after merging: ${d.kunden.length} kunden, ${d.projekte.length} projekte, ${d.wohnungen.length} wohnungen, ${d.zaehler.length} zaehler, ${d.stromvertraege.length} stromvertraege, ${d.abrechnungen.length} abrechnungen
merged rows: ${prepared.merges.length}, flat pairs: ${reviewed?.length ?? prepared.proposedPairs.length}${reviewed ? " (reviewed)" : " (proposed)"}, unpaired flats: ${prepared.unpairedFlats.length}
values left empty: ${prepared.issues.length}, contracts not imported: ${prepared.removedVertraege.length}
review files in ${resolve(reviewDir)}${command === "sql" ? "\nimport.sql written" : ""}`);
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
