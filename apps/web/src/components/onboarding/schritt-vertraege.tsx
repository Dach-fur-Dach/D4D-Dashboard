"use client";

import { Download } from "lucide-react";
import type { KundeProjekt } from "@d4d/shared";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { StepSection } from "@/components/ui/step-section";
import { ErrorState, LoadingBlocks } from "@/components/page-state";
import { StandardKonditionenSection } from "@/components/vertraege/standard-konditionen";
import { useVertragsdaten } from "@/components/vertraege/use-vertragsdaten";
import { VertraegeTabelle } from "@/components/vertraege/vertraege-tabelle";

/** Placeholders until D4D supplies the final documents (decided 2026-12-03). */
const MUSTER = [
  { href: "/downloads/muster-mieterstromvertrag.txt", label: "Muster-Mieterstromvertrag" },
  { href: "/downloads/muster-anschreiben.txt", label: "Muster-Anschreiben" },
];

/**
 * Onboarding step 3 "Mieterstromverträge aufsetzen": standard conditions, document templates, one contract per meter.
 * `onChanged` lets the stepper re-read the contracts, so the step turns "erledigt" right after the last signature is saved.
 */
export function SchrittVertraege({ projekt, onChanged }: { projekt: KundeProjekt; onChanged: () => void }) {
  const { data, error, loading, reload } = useVertragsdaten(projekt.id);
  const geaendert = () => {
    reload();
    onChanged();
  };

  if (!data) {
    if (error) return <ErrorState message={error.message} onRetry={reload} />;
    return loading ? <LoadingBlocks rows={2} /> : null;
  }

  return (
    <>
      <StandardKonditionenSection projektId={projekt.id} konditionen={data.konditionen} onGespeichert={geaendert} />

      <StepSection
        title="Mieterstromvertrag mit Ihren Mietparteien abschließen"
        description="Laden Sie den Vertrag und das Anschreiben herunter, ergänzen Sie die Daten Ihrer Mietparteien und lassen Sie den Vertrag unterschreiben."
      >
        <div className="flex flex-wrap gap-3">
          {MUSTER.map((m) => (
            <a key={m.href} href={m.href} download className={cn(buttonVariants({ variant: "ghost" }))}>
              <Download className="size-4" aria-hidden />
              {m.label}
            </a>
          ))}
        </div>
      </StepSection>

      <StepSection
        title="Verträge je Zähler"
        description="Alle Zähler, die Sie in Schritt 2 für den Mieterstrom markiert haben, auch Allgemeinstrom und Wärmepumpe. Legen Sie pro Zeile den Vertrag an; Preise, Verbrauch und Abschlag öffnen sich in der Zeile."
      >
        <VertraegeTabelle
          projektId={projekt.id}
          zeilen={data.zeilen.filter((z) => z.zaehler.mieterstrom)}
          konditionen={data.konditionen}
          onGeaendert={geaendert}
        />
      </StepSection>
    </>
  );
}
