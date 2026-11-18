import { MAX_EUR_PER_KWH, PLZ_PATTERN } from "../schema/columns";
import { tabName, type SheetRow } from "./sheet";

/** A sheet value that was not imported, with the reason. The review report lists every one, so nothing disappears silently. */
export interface Issue {
  tab: string;
  rowNumber: number;
  column: string;
  value: string;
  reason: string;
}

const PLZ = new RegExp(PLZ_PATTERN);
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const GERMAN_DATE = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/;

function validIsoDate(y: string, m: string, d: string): string | null {
  const iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== iso ? null : iso;
}

/** Accepts 408.75 and the German 1.234,5. Rejects anything else Number() would take, such as 0x1A or Infinity. */
function parseNumber(raw: string): number | null {
  const compact = raw.replace(/\s/g, "");
  const normalized = compact.includes(",") ? compact.replace(/\./g, "").replace(",", ".") : compact;
  return /^-?\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : null;
}

/** Typed readers for one sheet row. A value that fails its rule becomes null and is recorded as an Issue. */
export function cellReader(row: SheetRow, issues: Issue[]) {
  const raw = (column: string) => (row.cells[column] ?? "").trim();
  const drop = (column: string, reason: string): null => {
    issues.push({ tab: tabName(row.source, row.table), rowNumber: row.rowNumber, column, value: raw(column), reason });
    return null;
  };

  return {
    raw,
    drop,
    text: (column: string, maxLength?: number) => {
      const v = raw(column);
      if (!v) return null;
      return maxLength !== undefined && v.length > maxLength ? drop(column, `longer than ${maxLength} characters`) : v;
    },
    required: (column: string) => {
      const v = raw(column);
      if (!v) throw new Error(`${tabName(row.source, row.table)} row ${row.rowNumber}: ${column} is required`);
      return v;
    },
    bool: (column: string) => {
      const v = raw(column).toLowerCase();
      if (!v) return null;
      if (["true", "ja", "wahr", "1"].includes(v)) return true;
      if (["false", "nein", "falsch", "0"].includes(v)) return false;
      return drop(column, "not a yes/no value");
    },
    num: (column: string, range: { min?: number; max?: number } = {}) => {
      const v = raw(column);
      if (!v) return null;
      const n = parseNumber(v);
      if (n === null) return drop(column, "not a number");
      if (range.min !== undefined && n < range.min) return drop(column, `below ${range.min}`);
      if (range.max !== undefined && n > range.max) return drop(column, `above ${range.max}`);
      return n;
    },
    eurPerKwh: (column: string) => {
      const v = raw(column);
      if (!v) return null;
      const n = parseNumber(v);
      if (n === null) return drop(column, "not a number");
      return n >= 0 && n <= MAX_EUR_PER_KWH ? n : drop(column, `not a price in EUR per kWh (0 to ${MAX_EUR_PER_KWH})`);
    },
    date: (column: string) => {
      const v = raw(column);
      if (!v) return null;
      const m = ISO_DATE.exec(v) ?? GERMAN_DATE.exec(v);
      const iso = m ? (ISO_DATE.test(v) ? validIsoDate(m[1], m[2], m[3]) : validIsoDate(m[3], m[2], m[1])) : null;
      return iso ?? drop(column, "not a date");
    },
    /** Sheets drops the leading zero of a PLZ like 01234, so four digits are padded back. */
    plz: (column: string) => {
      const v = raw(column);
      if (!v) return null;
      const padded = /^\d{4}$/.test(v) ? `0${v}` : v;
      return PLZ.test(padded) ? padded : drop(column, "not a 5 digit PLZ");
    },
    email: (column: string) => {
      const v = raw(column);
      if (!v) return null;
      return /^[^@\s]+@[^@\s]+$/.test(v) ? v : drop(column, "not an email address");
    },
    /** Maps free text to an enum value through a lower-case lookup table. */
    mapped: <T extends string>(column: string, map: Readonly<Record<string, T>>) => {
      const v = raw(column);
      if (!v) return null;
      const key = v.toLowerCase();
      return Object.hasOwn(map, key) ? map[key] : drop(column, "no matching value in the schema");
    },
    melo: (column: string) => {
      const v = raw(column).replace(/\s/g, "").toUpperCase();
      if (!v) return null;
      return /^[A-Z]{2}[A-Z0-9]{31}$/.test(v) ? v : drop(column, "not a 33 character MeLo");
    },
    malo: (column: string) => {
      const v = raw(column).replace(/\s/g, "");
      if (!v) return null;
      return /^[0-9]{11}$/.test(v) ? v : drop(column, "not an 11 digit MaLo");
    },
  };
}

export type CellReader = ReturnType<typeof cellReader>;
