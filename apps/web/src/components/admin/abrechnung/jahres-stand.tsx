import Link from "next/link";
import type { AbrechnungUebersichtZeile } from "@d4d/shared";
import { cn } from "@/lib/utils";

/** Where a landlord's (or a building's) billing year stands, from the overview rows of its buildings. */
export type JahresStand = "bereit" | "teilweise" | "fehlt" | "erstellt" | "verschickt" | "keine";

export const STAND_REIHENFOLGE: JahresStand[] = ["bereit", "teilweise", "fehlt", "erstellt", "verschickt", "keine"];

export const STAND_LABEL: Record<JahresStand, string> = {
  bereit: "Bereit",
  teilweise: "Teilweise bereit",
  fehlt: "Daten fehlen",
  erstellt: "Erstellt",
  verschickt: "Verschickt",
  keine: "Keine Verträge",
};

const STAND_KLASSE: Record<JahresStand, string> = {
  bereit: "bg-success-light text-success",
  teilweise: "bg-warning-light text-warning",
  fehlt: "bg-danger-light text-danger",
  erstellt: "bg-brand-light text-brand-ink",
  verschickt: "bg-brand-light text-brand-ink",
  keine: "bg-surface-grau text-ink-muted",
};

export interface JahresZusammenfassung {
  stand: JahresStand;
  positionen: number;
  bereit: number;
  saldo: number;
}

export function fasseZusammen(zeilen: AbrechnungUebersichtZeile[]): JahresZusammenfassung {
  const mit = zeilen.filter((z) => z.positionen > 0);
  const positionen = mit.reduce((n, z) => n + z.positionen, 0);
  const bereit = mit.reduce((n, z) => n + z.bereit, 0);
  const saldo = Math.round(mit.reduce((n, z) => n + z.saldo, 0) * 100) / 100;
  const stand: JahresStand =
    mit.length === 0
      ? "keine"
      : mit.every((z) => z.status === "verschickt")
        ? "verschickt"
        : mit.every((z) => z.status === "erstellt" || z.status === "verschickt")
          ? "erstellt"
          : bereit === positionen
            ? "bereit"
            : bereit > 0
              ? "teilweise"
              : "fehlt";
  return { stand, positionen, bereit, saldo };
}

/** A coloured pill: the state and, while not written, how many contracts are ready. */
export function JahresChip({ jahr, z, href }: { jahr?: number; z: JahresZusammenfassung; href?: string }) {
  const zaehlt = z.stand === "bereit" || z.stand === "teilweise" || z.stand === "fehlt";
  const inhalt = (
    <>
      {jahr && <span className="font-semibold">{jahr}</span>}
      <span>{STAND_LABEL[z.stand]}</span>
      {zaehlt && (
        <span className="tabular-nums opacity-80">
          {z.bereit}/{z.positionen}
        </span>
      )}
    </>
  );
  const klasse = cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-[999px] px-2.5 py-1 text-[12.5px] font-medium", STAND_KLASSE[z.stand]);
  return href ? (
    <Link href={href} className={cn(klasse, "relative z-10 hover:outline-1 hover:outline-current")}>
      {inhalt}
    </Link>
  ) : (
    <span className={klasse}>{inhalt}</span>
  );
}

/** The current year and the two before it. */
export function abrechnungsJahre() {
  const aktuell = new Date().getFullYear();
  return [aktuell, aktuell - 1, aktuell - 2];
}
