"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ONBOARDING_STEPS, abschlagSpanne, type KundeProjekt } from "@d4d/shared";
import { erledigtCount, naechsterSchritt, onboardingHref, onboardingStates, useOnboardingDaten } from "@/lib/onboarding-stand";
import { formatDecimal } from "@/lib/utils";
import { ProgressMeter } from "@/components/progress-meter";

const euro = (v: number) => `${formatDecimal(v)} €`;

function Kennzahl({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] font-medium uppercase tracking-[0.08em] text-brand-ink">{label}</dt>
      <dd className="mt-2">{children}</dd>
    </div>
  );
}

/** Flat key figures next to the journey: onboarding progress, meters in the Mieterstrom and the Abschläge as sum and range. */
export function OnboardingStats({ projekt }: { projekt: KundeProjekt }) {
  const { data } = useOnboardingDaten(projekt.id);
  if (!data) return null;

  const states = onboardingStates(projekt, data);
  const erledigt = erledigtCount(states);
  const weiter = naechsterSchritt(states);
  const spanne = abschlagSpanne(data.vertraege);
  const mieterstromZaehler = data.zaehler.filter((z) => z.mieterstrom).length;

  return (
    <dl className="grid gap-x-10 gap-y-6 border-y border-line py-6 sm:grid-cols-2 xl:grid-cols-4">
      <Kennzahl label="Onboarding">
        <ProgressMeter done={erledigt} total={ONBOARDING_STEPS.length} label="Schritte erledigt" />
        {erledigt < ONBOARDING_STEPS.length && (
          <Link href={onboardingHref(weiter.key)} className="mt-3 inline-flex items-center gap-1.5 text-[14px] font-medium text-brand-ink hover:underline">
            Weiter mit: {weiter.label} <ArrowRight className="size-4" aria-hidden />
          </Link>
        )}
      </Kennzahl>
      <Kennzahl label="Zähler im Mieterstrom">
        <p className="text-[27px] font-medium leading-10 tabular-nums">{mieterstromZaehler}</p>
      </Kennzahl>
      <Kennzahl label="Abschläge gesamt">
        <p className="text-[27px] font-medium leading-10 tabular-nums">{spanne.anzahl ? `${euro(spanne.summe)} / Monat` : "–"}</p>
        <p className="text-[13px] text-ink-muted">{spanne.anzahl ? `${spanne.anzahl} laufende Verträge` : "Noch keine Verträge mit Abschlag"}</p>
      </Kennzahl>
      <Kennzahl label="Spanne pro Vertrag">
        <p className="text-[27px] font-medium leading-10 tabular-nums">
          {spanne.min === null || spanne.max === null ? "–" : spanne.min === spanne.max ? euro(spanne.min) : `${euro(spanne.min)} bis ${euro(spanne.max)}`}
        </p>
        <p className="text-[13px] text-ink-muted">Abschlag pro Monat</p>
      </Kennzahl>
    </dl>
  );
}
