"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { VERTRAGSSTATUS, VERTRAGSSTATUS_LABEL, type Vertragsstatus } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { useActiveProjekt } from "@/components/active-projekt";
import { JOURNEY, STEP_1 } from "@/lib/content";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { OverviewStats } from "@/components/portal/views";
import { ServiceCards, TerminButton } from "@/components/uebersicht/service-cards";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";

type StepState = "done" | "current" | "upcoming";

export function UebersichtView() {
  const { activeId } = useActiveProjekt();
  const { data, error, loading, reload } = useAsync(() => api.projekte.mine(activeId), [activeId]);
  const status: Vertragsstatus | undefined = data?.vertragsstatus ?? undefined;
  const [selected, setSelected] = useState<Vertragsstatus>();
  const [stepsOpen, setStepsOpen] = useState(false);

  // Stepper state reads straight from projekt.vertragsstatus. Step 1 is done before anyone logs in.
  const current = status ? VERTRAGSSTATUS.indexOf(status) : 0;
  const stateOf = (s: Vertragsstatus): StepState => {
    const i = VERTRAGSSTATUS.indexOf(s);
    return i < current ? "done" : i === current ? "current" : "upcoming";
  };

  useEffect(() => {
    if (status) setSelected(status === "beauftragung" ? "kickoff" : status);
  }, [data?.id, status]);

  const step = JOURNEY.find((s) => s.status === selected) ?? JOURNEY[0];

  return (
    <>
      <PageHeader title="Dashboard"
        subtitle="Ihr Weg zum Mieterstrom: wo Ihr Projekt steht und was als Nächstes kommt."
        actions={data && <TerminButton defaultEmail={data.basisdaten.kontakt.email} />} />
      {loading && !data && <LoadingBlocks rows={2} />}
      {error && !data && <ErrorState message={error.message} onRetry={reload} />}
      {data && step && (
        <div className="space-y-8">
          <section aria-live="polite" className="glass-inner rounded-lg p-6">
            <div className="flex flex-wrap items-center gap-3">
              <Badge tone={stateOf(step.status) === "current" ? "secondary" : stateOf(step.status) === "done" ? "success" : "muted"}>
                {stateOf(step.status) === "done" ? (
                  <>
                    <Check className="size-3.5" aria-hidden /> Abgeschlossen
                  </>
                ) : stateOf(step.status) === "current" ? (
                  "Aktueller Schritt"
                ) : (
                  "Folgt"
                )}
              </Badge>
              <span className="text-[13px] text-ink-soft">Schritt {step.number} von 6</span>
              <button
                type="button"
                onClick={() => setStepsOpen((o) => !o)}
                aria-expanded={stepsOpen}
                aria-controls="alle-schritte"
                className="ml-auto flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-semibold text-ink-soft hover:text-ink"
              >
                {stepsOpen ? "Schritte ausblenden" : "Alle Schritte"}
                <ChevronDown className={cn("size-4 transition-transform", stepsOpen && "rotate-180")} aria-hidden />
              </button>
            </div>

            {stepsOpen && (
              <ol id="alle-schritte" aria-label="Ihr Weg zum Mieterstrom" className="mt-5 grid grid-cols-3 gap-x-3 gap-y-4 2xl:grid-cols-6">
                <li className="flex flex-col items-center gap-1.5 text-center">
                  <span className="flex size-8 items-center justify-center rounded-full bg-brand text-on-brand">
                    <Check className="size-4" aria-hidden />
                  </span>
                  <span className="text-[12px] font-semibold leading-4">{STEP_1.title}</span>
                </li>
                {JOURNEY.map((s) => {
                  const st = stateOf(s.status);
                  return (
                    <li key={s.status}>
                      <button
                        type="button"
                        onClick={() => setSelected(s.status)}
                        aria-current={st === "current" ? "step" : undefined}
                        className={cn(
                          "flex w-full flex-col items-center gap-1.5 rounded-md px-1 py-1 text-center transition-colors",
                          s.status === selected ? "bg-white/90 shadow-soft" : "hover:bg-white/55",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-8 items-center justify-center rounded-full text-[13px] font-bold",
                            st === "done" && "bg-brand text-on-brand",
                            st === "current" && "bg-brand-secondary text-on-secondary shadow-[0_0_0_4px_rgba(252,215,139,0.5)]",
                            st === "upcoming" && "bg-white/80 text-ink-soft shadow-[inset_0_0_0_1px_rgba(86,96,105,0.45)]",
                          )}
                        >
                          {st === "done" ? <Check className="size-4" aria-hidden /> : s.number}
                        </span>
                        <span className="text-[12px] font-semibold leading-4 [overflow-wrap:anywhere]">{VERTRAGSSTATUS_LABEL[s.status]}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}

            <div className="mt-5 space-y-5">
              <div>
                <h2 className="text-[27px] font-bold leading-10">{step.title}</h2>
                <p className="mt-1 text-[16px] leading-6 text-ink-soft">
                  {stateOf(step.status) !== "upcoming" && step.reachedSummary ? step.reachedSummary : step.summary}
                </p>
              </div>
              {step.points.length > 0 && (
                <details className="rounded-md bg-black/[0.04] px-4 py-3">
                  <summary className="cursor-pointer text-[14px] font-semibold leading-5">Was passiert in diesem Schritt?</summary>
                  <ul className="mt-3 space-y-2">
                    {step.points.map((p) => (
                      <li key={p} className="flex gap-3 text-[15px] leading-6">
                        <span className="mt-2 size-2 shrink-0 rounded-full bg-brand" aria-hidden />
                        {p}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {step.actions && (
                <div className="flex flex-wrap gap-3 pt-1">
                  {step.actions.slice(0, 1).map((a) => (
                    <Link key={a.href} href={a.href} className={buttonVariants()}>
                      {a.label} <ArrowRight className="size-4" aria-hidden />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </section>

          <OverviewStats projekt={data} />
          <ServiceCards projekt={data} />
        </div>
      )}
    </>
  );
}
