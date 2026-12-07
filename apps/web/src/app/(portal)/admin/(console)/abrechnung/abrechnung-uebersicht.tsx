"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import type { AbrechnungUebersichtZeile } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import {
  abrechnungsJahre,
  fasseZusammen,
  JahresChip,
  STAND_LABEL,
  STAND_REIHENFOLGE,
  type JahresStand,
  type JahresZusammenfassung,
} from "@/components/admin/abrechnung/jahres-stand";
import { Table, TBody, TCell, TH, THead, TRow } from "@/components/ui/data-table";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";

interface VermieterZeile {
  kundeId: string;
  name: string;
  gebaeude: string[];
  jahre: Map<number, JahresZusammenfassung>;
}

const pill = (aktiv: boolean) =>
  cn(
    "rounded-[999px] px-3.5 py-1.5 text-[13px] font-medium transition-colors",
    aktiv ? "bg-ink text-white" : "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--line-strong)] hover:bg-surface-grau",
  );

/** One row per landlord, with the state of each year from their buildings. */
function nachVermieter(jahre: number[], listen: AbrechnungUebersichtZeile[][]): VermieterZeile[] {
  const zeilen = new Map<string, VermieterZeile>();
  for (const z of listen[0] ?? []) {
    const v: VermieterZeile = zeilen.get(z.kundeId) ?? { kundeId: z.kundeId, name: z.vermieter || "Vermieter ohne Namen", gebaeude: [], jahre: new Map() };
    v.gebaeude.push(z.projektname || "Projekt ohne Namen");
    zeilen.set(z.kundeId, v);
  }
  jahre.forEach((jahr, i) => {
    for (const v of zeilen.values()) v.jahre.set(jahr, fasseZusammen((listen[i] ?? []).filter((z) => z.kundeId === v.kundeId)));
  });
  return [...zeilen.values()];
}

export function AbrechnungUebersicht({ jahr }: { jahr: number }) {
  const jahre = abrechnungsJahre();
  const fokus = jahre.includes(jahr) ? jahr : jahre[0];
  const { data, error, loading, reload } = useAsync(() => Promise.all(jahre.map((j) => api.abrechnung.uebersicht(j))), []);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<JahresStand | "alle">("alle");

  const vermieter = useMemo(() => (data ? nachVermieter(jahre, data) : []), [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const stand = (v: VermieterZeile) => v.jahre.get(fokus)?.stand ?? "keine";
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return vermieter
      .filter((v) => (filter === "alle" || stand(v) === filter) && (!needle || [v.name, ...v.gebaeude].some((t) => t.toLowerCase().includes(needle))))
      .sort((a, b) => STAND_REIHENFOLGE.indexOf(stand(a)) - STAND_REIHENFOLGE.indexOf(stand(b)) || a.name.localeCompare(b.name, "de"));
  }, [vermieter, q, filter, fokus]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHeader title="Abrechnung" subtitle="Welche Vermieter bereit für die Abrechnung sind. Bereite Vermieter stehen oben; ein Klick öffnet ihre Gebäude und Jahre." />
      <nav aria-label="Jahr für Kennzahlen und Sortierung" className="-mt-2 mb-6 flex flex-wrap gap-2">
        {jahre.map((j) => (
          <Link key={j} href={`/admin/abrechnung?jahr=${j}`} aria-current={j === fokus ? "page" : undefined} className={pill(j === fokus)}>
            {j}
          </Link>
        ))}
      </nav>
      {loading && !data && <LoadingBlocks rows={2} />}
      {error && !data && <ErrorState message={error.message} onRetry={reload} />}
      {data && (
        <div className="space-y-6">
          <Kennzahlen vermieter={vermieter} stand={stand} jahr={fokus} />
          <div className="glass-inner rounded-xl p-4 sm:p-6 xl:p-8">
            <div className="mb-6 flex flex-col gap-4">
              <div className="relative w-full max-w-md">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
                <input
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Vermieter oder Gebäude suchen"
                  aria-label="Vermieter durchsuchen"
                  className="glass-field w-full rounded-sm py-2.5 pl-10 pr-3.5 text-[15px] leading-[22px] placeholder:text-ink-muted"
                />
              </div>
              <div role="group" aria-label={`Nach Stand ${fokus} filtern`} className="flex flex-wrap gap-2">
                {(["alle", ...STAND_REIHENFOLGE] as const).map((s) => (
                  <button key={s} type="button" onClick={() => setFilter(s)} aria-pressed={filter === s} className={pill(filter === s)}>
                    {s === "alle" ? "Alle" : STAND_LABEL[s]}{" "}
                    <span className="tabular-nums opacity-70">{s === "alle" ? vermieter.length : vermieter.filter((v) => stand(v) === s).length}</span>
                  </button>
                ))}
              </div>
            </div>
            {rows.length === 0 ? (
              <p className="py-12 text-center text-[15px] text-ink-muted">Keine Vermieter für diese Auswahl.</p>
            ) : (
              <Table caption="Abrechnungsstand je Vermieter">
                <THead>
                  <TH>Vermieter</TH>
                  {jahre.map((j) => (
                    <TH key={j}>{j}</TH>
                  ))}
                  <TH className="md:w-8">
                    <span className="sr-only">Öffnen</span>
                  </TH>
                </THead>
                <TBody>
                  {rows.map((v) => (
                    <TRow key={v.kundeId} className="relative transition-colors hover:bg-surface-grau">
                      <TCell className="[&>span]:flex-1 [&>span]:text-left">
                        <Link
                          href={`/admin/abrechnung/vermieter/${v.kundeId}?jahr=${fokus}`}
                          className="block truncate font-medium after:absolute after:inset-0 focus-visible:after:outline-[3px] focus-visible:after:-outline-offset-3 focus-visible:after:outline-ink"
                        >
                          {v.name}
                        </Link>
                        <span className="block max-w-[56ch] truncate text-[13px] text-ink-muted">{v.gebaeude.join(" · ")}</span>
                      </TCell>
                      {jahre.map((j) => (
                        <TCell key={j} label={String(j)}>
                          <JahresChip z={v.jahre.get(j) ?? fasseZusammen([])} href={`/admin/abrechnung/vermieter/${v.kundeId}?jahr=${j}`} />
                        </TCell>
                      ))}
                      <TCell className="hidden text-ink-muted md:table-cell">
                        <ChevronRight className="size-4" aria-hidden />
                      </TCell>
                    </TRow>
                  ))}
                </TBody>
              </Table>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Kennzahlen({ vermieter, stand, jahr }: { vermieter: VermieterZeile[]; stand: (v: VermieterZeile) => JahresStand; jahr: number }) {
  const anzahl = (...s: JahresStand[]) => vermieter.filter((v) => s.includes(stand(v))).length;
  const items: [label: string, value: number, klasse: string][] = [
    [`Bereit ${jahr}`, anzahl("bereit"), "text-success"],
    ["Teilweise bereit", anzahl("teilweise"), "text-warning"],
    ["Daten fehlen", anzahl("fehlt"), "text-danger"],
    ["Erstellt oder verschickt", anzahl("erstellt", "verschickt"), "text-brand-ink"],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line shadow-[inset_0_0_0_1px_var(--line)] lg:grid-cols-4">
      {items.map(([label, value, klasse]) => (
        <div key={label} className="bg-surface px-5 py-4 xl:px-6 xl:py-5">
          <dt className="text-[12px] font-medium uppercase tracking-[0.08em] text-brand-ink">{label}</dt>
          <dd className={cn("mt-1 text-[30px] font-medium leading-9 tracking-[-0.02em] tabular-nums", klasse)}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
