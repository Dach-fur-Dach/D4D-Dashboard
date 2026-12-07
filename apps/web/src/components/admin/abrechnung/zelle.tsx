"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** Red: the bill needs a value that is missing. Yellow: present, but worth a look. Green: complete. */
export type ZellenZustand = "fehlt" | "pruefen" | "ok";

const ZUSTAND_KLASSE: Record<ZellenZustand, string> = {
  fehlt: "bg-danger-light text-danger",
  pruefen: "bg-warning-light text-warning",
  ok: "bg-success-light/60",
};

export const zellenRahmen = "h-9 whitespace-nowrap border-b border-r border-line px-2 text-[13px] leading-9";

type Art =
  | { typ: "text" }
  | { typ: "zahl"; stellen?: number }
  | { typ: "datum" }
  | { typ: "auswahl"; optionen: readonly (readonly [wert: string, label: string])[] };

interface Props {
  wert: string | number | null;
  art: Art;
  zustand?: ZellenZustand;
  /** Shown while empty, in grey. */
  platzhalter?: string;
  /** Read-only while the year's invoices are written or the cell does not apply. */
  gesperrt?: boolean;
  ausrichtung?: "links" | "rechts";
  label: string;
  className?: string;
  onSave: (wert: string | number | null) => Promise<void>;
}

/** "1.234,5" and "1234.5" to 1234.5; empty to null; anything else to NaN. */
export function leseZahl(text: string): number | null {
  const t = text.trim().replace(/\s/g, "");
  if (!t) return null;
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
}

function anzeige(wert: Props["wert"], art: Art): string {
  if (wert === null || wert === "") return "";
  if (art.typ === "zahl") return Number(wert).toLocaleString("de-DE", { maximumFractionDigits: art.stellen ?? 3 });
  if (art.typ === "datum") return new Date(`${wert}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC" });
  if (art.typ === "auswahl") return art.optionen.find(([w]) => w === wert)?.[1] ?? String(wert);
  return String(wert);
}

/** One spreadsheet cell: click to edit, Enter or leaving the cell saves, Escape cancels. */
export function Zelle({ wert, art, zustand, platzhalter, gesperrt, ausrichtung = "links", label, className, onSave }: Props) {
  const [entwurf, setEntwurf] = useState<string | null>(null);
  const [speichert, setSpeichert] = useState(false);
  const klasse = cn(zellenRahmen, zustand && ZUSTAND_KLASSE[zustand], ausrichtung === "rechts" && "text-right tabular-nums", className);
  const text = anzeige(wert, art);

  async function uebernehmen() {
    if (entwurf === null) return;
    const roh = entwurf;
    setEntwurf(null);
    const neu = art.typ === "zahl" ? leseZahl(roh) : roh.trim() === "" ? null : roh.trim();
    if (typeof neu === "number" && Number.isNaN(neu)) return;
    if (neu === wert || (neu === null && (wert === null || wert === ""))) return;
    setSpeichert(true);
    await onSave(neu);
    setSpeichert(false);
  }

  if (gesperrt) {
    return (
      <td className={klasse}>
        {text || <span className="text-ink-muted">{platzhalter}</span>}
      </td>
    );
  }

  if (entwurf !== null) {
    const gemeinsam = {
      autoFocus: true,
      "aria-label": label,
      value: entwurf,
      onBlur: () => void uebernehmen(),
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "Enter") (e.target as HTMLElement).blur();
        if (e.key === "Escape") setEntwurf(null);
      },
      className: cn("h-8 w-full min-w-[6rem] rounded-xs bg-surface px-1.5 text-[13px] outline-2 outline-ink", ausrichtung === "rechts" && "text-right"),
    };
    return (
      <td className={cn(klasse, "p-0.5")}>
        {art.typ === "auswahl" ? (
          <select {...gemeinsam} onChange={(e) => setEntwurf(e.target.value)}>
            {art.optionen.map(([w, l]) => (
              <option key={w} value={w}>
                {l}
              </option>
            ))}
          </select>
        ) : (
          <input
            {...gemeinsam}
            type={art.typ === "datum" ? "date" : "text"}
            inputMode={art.typ === "zahl" ? "decimal" : undefined}
            onChange={(e) => setEntwurf(e.target.value)}
          />
        )}
      </td>
    );
  }

  return (
    <td className={cn(klasse, "p-0")}>
      <button
        type="button"
        aria-label={`${label} bearbeiten${text ? `: ${text}` : ""}`}
        disabled={speichert}
        onClick={() => setEntwurf(wert === null ? "" : art.typ === "zahl" ? text.replace(/\./g, "") : String(wert))}
        className={cn(
          "block h-9 w-full px-2 text-inherit hover:outline-1 hover:-outline-offset-1 hover:outline-ink-faint focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink",
          ausrichtung === "rechts" ? "text-right" : "text-left",
          speichert && "opacity-50",
        )}
      >
        {text || <span className="text-ink-muted">{platzhalter ?? "–"}</span>}
      </button>
    </td>
  );
}

/** A computed value: no colour, never editable. */
export function Wert({ children, ausrichtung = "rechts", className }: { children: React.ReactNode; ausrichtung?: "links" | "rechts"; className?: string }) {
  return <td className={cn(zellenRahmen, ausrichtung === "rechts" && "text-right tabular-nums", className)}>{children}</td>;
}
