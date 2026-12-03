import type { Belegung } from "@d4d/shared";

export function mieterName(b: Pick<Belegung, "vorname" | "nachname" | "anonymisiert">) {
  if (b.anonymisiert) return "Anonymisiert";
  return [b.vorname, b.nachname].filter(Boolean).join(" ") || "Name fehlt";
}
