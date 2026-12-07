import type { ZaehlerstandImport } from "@d4d/shared";

/** Header and one example line of the import template. The example number is made up. */
export const ZAEHLERSTAND_VORLAGE = "Zählernummer;Datum;Zählerstand\n1EBZ0100012345;31.12.2026;12345,6\n";

type Zeile = ZaehlerstandImport["zeilen"][number];

export interface CsvErgebnis {
  zeilen: Zeile[];
  /** German messages with the line number of the file. */
  fehler: string[];
}

/** "31.12.2026" or "2026-12-31" to an ISO date; null when it is no real date. */
function isoDatum(text: string): string | null {
  const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(text);
  const iso = de ? `${de[3]}-${de[2].padStart(2, "0")}-${de[1].padStart(2, "0")}` : /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

/** "12.345,6", "12345,6" and "12345.6" to 12345.6. A dot without a comma counts as a thousands separator only in the "12.345" form. */
function zahl(text: string): number | null {
  const t = text.replace(/\s/g, "");
  const normal = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "") : t;
  if (!/^\d+(\.\d+)?$/.test(normal)) return null;
  return Number(normal);
}

/** Parses the template "Zählernummer;Datum;Zählerstand" (semicolon or tab, header optional). */
export function parseZaehlerstandCsv(text: string): CsvErgebnis {
  const zeilen: Zeile[] = [];
  const fehler: string[] = [];
  text
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .forEach((roh, i) => {
      if (!roh.trim()) return;
      const [nummer = "", datumText = "", standText = ""] = roh.split(/[;\t]/).map((s) => s.trim().replace(/^"|"$/g, ""));
      if (i === 0 && /z(ä|ae)hler/i.test(nummer)) return;
      const datum = isoDatum(datumText);
      const stand = zahl(standText);
      if (!nummer) fehler.push(`Zeile ${i + 1}: Zählernummer fehlt`);
      else if (!datum) fehler.push(`Zeile ${i + 1}: Datum „${datumText}“ ist ungültig`);
      else if (stand === null) fehler.push(`Zeile ${i + 1}: Zählerstand „${standText}“ ist keine Zahl`);
      else zeilen.push({ zaehlernummer: nummer, datum, stand });
    });
  return { zeilen, fehler };
}
