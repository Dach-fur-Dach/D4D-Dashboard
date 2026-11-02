"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { VERTRAGSSTATUS, type Vertragsstatus } from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { JOURNEY, STEP_1 } from "@/lib/content";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { ServiceCards } from "@/components/uebersicht/service-cards";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";

type StepState = "done" | "current" | "upcoming";

export function UebersichtView() {
  const { data, error, loading, reload } = useAsync(() => api.projekte.mine(), []);
  const status: Vertragsstatus | undefined = data?.vertragsstatus;
  const [selected, setSelected] = useState<Vertragsstatus>();

  // Stepper state reads straight from projekt.vertragsstatus. Step 1 is done before anyone logs in.
  const current = status ? VERTRAGSSTATUS.indexOf(status) : 0;
  const stateOf = (s: Vertragsstatus): StepState => {
    const i = VERTRAGSSTATUS.indexOf(s);
    return i < current ? "done" : i === current ? "current" : "upcoming";
  };
  const completed = status ? Math.max(current, 1) : 0; // step 1 always counts
  const percent = Math.round((completed / VERTRAGSSTATUS.length) * 100);

  useEffect(() => {
    if (status && !selected) setSelected(status === "beauftragung" ? "kickoff" : status);
  }, [status, selected]);

  const step = JOURNEY.find((s) => s.status === selected) ?? JOURNEY[0];

  return (
    <>
      <PageHeader title="Übersicht" subtitle="Ihr Weg zum Mieterstrom: wo Ihr Projekt steht und was als Nächstes kommt." />
      {loading && !data && <LoadingBlocks rows={2} />}
      {error && !data && <ErrorState message={error.message} onRetry={reload} />}
      {data && step && (
        <div className="space-y-8">
          <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
            {/* Vertical stepper */}
            <nav aria-label="Ihr Weg zum Mieterstrom" className="glass-inner rounded-lg p-4">
              <div className="flex items-center gap-3 rounded-md px-2 py-2.5">
                <span className="z-10 flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand">
                  <Check className="size-4" aria-hidden />
                </span>
                <div>
                  <p className="text-[14px] font-semibold leading-5">
                    {STEP_1.number}. {STEP_1.title}
                  </p>
                  <p className="text-[12px] leading-[18px] text-ink-soft">Abgeschlossen</p>
                </div>
              </div>
              <ol className="relative">
                {JOURNEY.map((s, i) => {
                  const st = stateOf(s.status);
                  const active = s.status === selected;
                  return (
                    <li key={s.status} className="relative">
                      {/* connector to the previous step */}
                      <span
                        className={cn("absolute left-[25px] top-[-14px] h-7 w-0.5", st === "upcoming" ? "bg-ink-soft/25" : "bg-brand")}
                        aria-hidden
                      />
                      <button
                        type="button"
                        onClick={() => setSelected(s.status)}
                        aria-current={st === "current" ? "step" : undefined}
                        className={cn(
                          "flex w-full items-center gap-3 rounded-md px-2 py-2.5 text-left transition-colors",
                          active ? "bg-white/90 shadow-soft" : "hover:bg-white/55",
                        )}
                      >
                        <span
                          className={cn(
                            "z-10 flex size-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold",
                            st === "done" && "bg-brand text-on-brand",
                            st === "current" && "bg-brand-secondary text-on-secondary shadow-[0_0_0_4px_rgba(252,215,139,0.5)]",
                            st === "upcoming" && "bg-white/80 text-ink-soft shadow-[inset_0_0_0_1px_rgba(86,96,105,0.45)]",
                          )}
                        >
                          {st === "done" ? <Check className="size-4" aria-hidden /> : s.number}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[14px] font-semibold leading-5">{s.title}</span>
                          <span className="block text-[12px] leading-[18px] text-ink-soft">
                            {st === "done" ? "Abgeschlossen" : st === "current" ? "Aktueller Schritt" : "Folgt"}
                          </span>
                        </span>
                      </button>
                      {i === JOURNEY.length - 1 && null}
                    </li>
                  );
                })}
              </ol>
            </nav>

            {/* Step detail */}
            <section aria-live="polite" className="glass-inner rounded-lg">
              <div className="border-b border-white/70 px-6 pb-4 pt-5">
                <div className="flex items-center justify-between text-[13px] font-semibold">
                  <span>Gesamtfortschritt</span>
                  <span>{percent} %</span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Gesamtfortschritt"
                  className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/80"
                >
                  <div className="h-full rounded-full bg-gradient-to-r from-brand to-brand-secondary transition-[width] duration-500" style={{ width: `${percent}%` }} />
                </div>
              </div>
              <div className="space-y-5 p-6">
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
                </div>
                <div>
                  <h2 className="text-[27px] font-bold leading-10">{step.title}</h2>
                  <p className="mt-1 text-[16px] leading-6 text-ink-soft">{step.summary}</p>
                </div>
                {step.points.length > 0 && (
                  <ul className="space-y-2">
                    {step.points.map((p) => (
                      <li key={p} className="flex gap-3 text-[15px] leading-6">
                        <span className="mt-2 size-2 shrink-0 rounded-full bg-brand" aria-hidden />
                        {p}
                      </li>
                    ))}
                  </ul>
                )}
                {step.actions && (
                  <div className="flex flex-wrap gap-3 pt-1">
                    {step.actions.map((a, i) => (
                      <Link key={a.href} href={a.href} className={buttonVariants({ variant: i === 0 ? "primary" : "glass" })}>
                        {a.label} <ArrowRight className="size-4" aria-hidden />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          <ServiceCards projekt={data} />
        </div>
      )}
    </>
  );
}
