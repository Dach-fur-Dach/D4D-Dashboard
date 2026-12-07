"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight } from "lucide-react";
import type { AbrechnungUebersichtZeile } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { Saldo } from "@/components/admin/abrechnung-anzeige";
import { abrechnungsJahre, fasseZusammen, JahresChip } from "@/components/admin/abrechnung/jahres-stand";
import { JahrPanel } from "@/components/admin/abrechnung/jahr-panel";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";

/** A landlord's buildings, each with one fold-out sheet per billing year. */
export function VermieterAbrechnung({ kundeId, jahr }: { kundeId: string; jahr: number }) {
  const jahre = abrechnungsJahre();
  const { data, error, loading, reload } = useAsync(
    () => Promise.all(jahre.map((j) => api.abrechnung.uebersicht(j).then((zeilen) => zeilen.filter((z) => z.kundeId === kundeId)))),
    [kundeId],
  );
  const gebaeude = data?.[0] ?? [];

  return (
    <>
      <Link href={`/admin/abrechnung?jahr=${jahr}`} className="mb-6 inline-flex items-center gap-1.5 text-[14px] font-medium text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Alle Vermieter
      </Link>
      {loading && !data && <LoadingBlocks rows={2} />}
      {error && !data && <ErrorState message={error.message} onRetry={reload} />}
      {data && gebaeude.length === 0 && <ErrorState message="Für diesen Vermieter gibt es keine Projekte." onRetry={reload} />}
      {data && gebaeude.length > 0 && (
        <>
          <PageHeader
            title={gebaeude[0].vermieter || "Vermieter ohne Namen"}
            subtitle={`${gebaeude.length} Gebäude. Jedes Jahr klappt zu einer Tabelle auf, in der jede Zelle bearbeitet werden kann.`}
          />
          <div className="space-y-6">
            {gebaeude.map((g) => (
              <Gebaeude
                key={g.projektId}
                projekt={g}
                jahre={jahre.map((j, i) => [j, (data[i] ?? []).filter((z) => z.projektId === g.projektId)] as const)}
                offenesJahr={jahr}
                onChanged={reload}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Gebaeude({
  projekt,
  jahre,
  offenesJahr,
  onChanged,
}: {
  projekt: AbrechnungUebersichtZeile;
  jahre: (readonly [number, AbrechnungUebersichtZeile[]])[];
  offenesJahr: number;
  onChanged: () => void;
}) {
  return (
    <section aria-labelledby={`gebaeude-${projekt.projektId}`} className="glass-inner rounded-xl p-4 sm:p-6">
      <h2 id={`gebaeude-${projekt.projektId}`} className="mb-4 text-[19px] font-medium tracking-[-0.01em]">
        {projekt.projektname || "Projekt ohne Namen"}
      </h2>
      <div className="space-y-2">
        {jahre.map(([jahr, zeilen]) => (
          <JahrZeile key={jahr} projektId={projekt.projektId} jahr={jahr} zeilen={zeilen} offen={jahr === offenesJahr} onChanged={onChanged} />
        ))}
      </div>
    </section>
  );
}

function JahrZeile({
  projektId,
  jahr,
  zeilen,
  offen: anfangsOffen,
  onChanged,
}: {
  projektId: string;
  jahr: number;
  zeilen: AbrechnungUebersichtZeile[];
  offen: boolean;
  onChanged: () => void;
}) {
  const [offen, setOffen] = useState(anfangsOffen);
  const z = fasseZusammen(zeilen);
  return (
    <details open={offen} onToggle={(e) => setOffen(e.currentTarget.open)} className="rounded-md bg-surface shadow-[inset_0_0_0_1px_var(--line)]">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <ChevronRight className={cn("size-4 text-ink-muted transition-transform", offen && "rotate-90")} aria-hidden />
        <span className="text-[16px] font-semibold tabular-nums">{jahr}</span>
        <JahresChip z={z} />
        {z.positionen > 0 && (
          <span className="ml-auto text-[13.5px]">
            <Saldo wert={z.saldo} />
          </span>
        )}
      </summary>
      {offen && (
        <div className="border-t border-line p-4">
          <JahrPanel projektId={projektId} jahr={jahr} onChanged={onChanged} />
        </div>
      )}
    </details>
  );
}
