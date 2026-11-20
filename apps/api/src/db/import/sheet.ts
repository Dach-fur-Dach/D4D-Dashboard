import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCsv } from "./csv";

export const TABLES = ["kunde", "projekt", "wohnung", "zaehler", "stromvertrag", "abrechnung"] as const;
export type Table = (typeof TABLES)[number];

/** The sheet holds every table twice: the main tabs and a second source in tabs prefixed ZF_. */
export type Source = "main" | "zf";

export interface SheetRow {
  source: Source;
  table: Table;
  /** Row number as shown in Google Sheets (header is row 1). */
  rowNumber: number;
  cells: Record<string, string>;
}

/** NUL and other control characters (line breaks and tabs are allowed) have no place in sheet data and would cut the SQL short. */
// eslint-disable-next-line no-control-regex -- matching control characters is the point of this pattern.
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export const tabName =(source: Source, table: Table) => (source === "zf" ? `ZF_${table}` : table);

/** Reads one CSV per tab, named like the tab (`kunde.csv`, `ZF_kunde.csv`). Missing tabs count as empty. */
export function readSheet(csvDir: string): SheetRow[] {
  const rows: SheetRow[] = [];
  for (const source of ["main", "zf"] as const) {
    for (const table of TABLES) {
      const file = join(csvDir, `${tabName(source, table)}.csv`);
      if (!existsSync(file)) continue;
      const [header, ...body] = parseCsv(readFileSync(file, "utf8"));
      body.forEach((cells, i) => {
        if (!cells.some((c) => c.trim())) return;
        if (cells.some((c) => CONTROL_CHARS.test(c))) throw new Error(`${tabName(source, table)} row ${i + 2}: contains control characters`);
        rows.push({ source, table, rowNumber: i + 2, cells: Object.fromEntries(header.map((h, j) => [h.trim(), cells[j] ?? ""])) });
      });
    }
  }
  return rows;
}
