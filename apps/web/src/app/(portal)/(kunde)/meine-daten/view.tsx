"use client";

import { useCallback, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, ClipboardList, FileSignature, Gauge, MonitorSmartphone, Wrench, type LucideIcon } from "lucide-react";
import { ONBOARDING_STEPS, type KundeProjekt, type OnboardingStepKey, type OnboardingStepState } from "@d4d/shared";
import { notifyProjektSaved, useActiveProjekt } from "@/components/active-projekt";
import { ErrorState, LoadingBlocks, PageHeader } from "@/components/page-state";
import { SchrittBasisdaten } from "@/components/onboarding/schritt-basisdaten";
import { SchrittInstallation } from "@/components/onboarding/schritt-installation";
import { SchrittPortal } from "@/components/onboarding/schritt-portal";
import { SchrittVertraege } from "@/components/onboarding/schritt-vertraege";
import { SchrittZaehler, useZaehlerBestaetigt } from "@/components/onboarding/schritt-zaehler";
import { useOnboarding } from "@/components/onboarding/use-onboarding";
import { FaqBlock } from "@/components/ui/faq-block";
import { StepCard } from "@/components/ui/step-card";
import { StepNav } from "@/components/ui/step-nav";
import { Stepper, type StepState } from "@/components/ui/stepper";
import { useToast } from "@/components/ui/toast";
import { KICKOFF_BUCHEN_HREF, ONBOARDING_FAQ, ONBOARDING_SUBTITLE, ONBOARDING_TITLE } from "@/lib/onboarding-content";
import { offenePunkte } from "@/lib/onboarding-stand";
import { stepFromSlug, stepHref } from "@/lib/sections";

const ICON: Record<OnboardingStepKey, LucideIcon> = {
  basisdaten: ClipboardList,
  zaehler: Gauge,
  vertraege: FileSignature,
  installation: Wrench,
  portal: MonitorSmartphone,
};

/** Steps 1 to 3 hold the landlord's own data; the onboarding is complete for them once these are done. */
const PFLICHT_SCHRITTE: OnboardingStepKey[] = ["basisdaten", "zaehler", "vertraege"];

/**
 * Rendered by the meine-daten layout, so the loaded data survives moving between steps. The page under [schritt] only
 * validates the slug; an unknown slug renders its not-found or redirect without the onboarding around it.
 */
export function OnboardingLayoutView({ children }: { children: React.ReactNode }) {
  const { schritt } = useParams<{ schritt?: string }>();
  const { activeId } = useActiveProjekt();
  const step = schritt ? stepFromSlug(schritt) : undefined;
  if (!step) return children;
  return (
    <>
      <Onboarding key={activeId ?? "erstes-projekt"} activeId={activeId} step={step} />
      {children}
    </>
  );
}

function Onboarding({ activeId, step }: { activeId: string | undefined; step: OnboardingStepKey }) {
  const router = useRouter();
  const o = useOnboarding(activeId);
  const dirty = useRef(false);
  const onDirtyChange = useCallback((d: boolean) => {
    dirty.current = d;
  }, []);

  const bestaetigung = useZaehlerBestaetigt(o.projekt?.id);

  useLeaveWarning(dirty);
  useOnStepChange(step, o.refreshVertraege);

  function goTo(key: OnboardingStepKey) {
    if (key === step) return;
    if (dirty.current && !window.confirm("Sie haben ungespeicherte Änderungen. Trotzdem wechseln?")) return;
    dirty.current = false;
    router.push(stepHref(key));
  }

  return (
    <>
      <PageHeader title={ONBOARDING_TITLE} subtitle={ONBOARDING_SUBTITLE} />
      {!o.projekt && !o.projektError && <LoadingBlocks />}
      {!o.projekt && o.projektError && <ErrorState message={o.projektError} onRetry={o.reload} />}
      {o.projekt && o.states && (
        <OnboardingSteps
          step={step}
          states={o.states}
          goTo={goTo}
          zaehlerBestaetigt={bestaetigung[0]}
          offen={offenePunkte(step, {
            basisdaten: o.projekt.basisdaten,
            steuer: o.projekt.steuer,
            zaehler: o.zaehler.data ?? [],
            vertraege: o.vertraege.data ?? [],
            installationStatus: o.installation.data?.status ?? null,
            portalFreigeschaltet: o.projekt.portalFreigeschaltet,
          })}
          body={<StepBody step={step} onboarding={o} projekt={o.projekt} onDirtyChange={onDirtyChange} goTo={goTo} bestaetigung={bestaetigung} />}
        />
      )}
    </>
  );
}

type Onboarding = ReturnType<typeof useOnboarding>;
type StepStates = Record<OnboardingStepKey, OnboardingStepState>;

function OnboardingSteps({
  step,
  states,
  goTo,
  body,
  zaehlerBestaetigt: bestaetigt,
  offen,
}: {
  step: OnboardingStepKey;
  states: StepStates;
  offen: string[];
  goTo: (key: OnboardingStepKey) => void;
  body: React.ReactNode;
  zaehlerBestaetigt: boolean;
}) {
  const index = ONBOARDING_STEPS.findIndex((s) => s.key === step);
  const prev = ONBOARDING_STEPS[index - 1]?.key;
  const next = ONBOARDING_STEPS[index + 1]?.key;

  const stepperSteps = ONBOARDING_STEPS.map((s) => ({
    key: s.key,
    label: s.label,
    state: (s.key === step && states[s.key] === "offen" ? "aktiv" : states[s.key]) as StepState,
  }));

  return (
    <div className="space-y-8 lg:space-y-10">
      <Stepper
        steps={stepperSteps}
        current={step}
        onSelect={(key) => {
          const target = stepFromSlug(key);
          if (target) goTo(target);
        }}
      />
      <StepCard number={index + 1} title={ONBOARDING_STEPS[index].label} state={states[step]} icon={ICON[step]} offen={offen}>
        {body}
      </StepCard>
      <div>
        {next ? (
          <StepNav
            current={index + 1}
            total={ONBOARDING_STEPS.length}
            onBack={prev ? () => goTo(prev) : undefined}
            onNext={() => goTo(next)}
            nextDisabled={step === "zaehler" && !bestaetigt}
          />
        ) : (
          <AbschlussNav states={states} onBack={prev ? () => goTo(prev) : undefined} />
        )}
        {step === "zaehler" && !bestaetigt && (
          <p className="text-right text-[13px] leading-[18px] text-ink-muted">Bitte bestätigen Sie zuerst, dass alle Zähler erfasst sind.</p>
        )}
      </div>
      <FaqBlock items={ONBOARDING_FAQ[step]} />
    </div>
  );
}

function AbschlussNav({ states, onBack }: { states: StepStates; onBack?: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const vollstaendig = PFLICHT_SCHRITTE.every((k) => states[k] === "erledigt");
  return (
    <>
      <StepNav
        current={ONBOARDING_STEPS.length}
        total={ONBOARDING_STEPS.length}
        onBack={onBack}
        onNext={() => {
          toast.push({ tone: "success", title: "Vielen Dank!", description: "Ihre Angaben sind vollständig. Wir melden uns zu den nächsten Schritten." });
          router.push("/uebersicht");
        }}
        nextLabel={vollstaendig ? "Onboarding abschließen" : "Noch nicht vollständig"}
        nextDisabled={!vollstaendig}
      />
      <p className="mt-4 text-center text-[14px] leading-5 text-ink-muted">
        Unsicher?{" "}
        <a href={KICKOFF_BUCHEN_HREF} className="inline-flex items-center gap-1 font-medium text-ink underline underline-offset-2 hover:text-brand-ink">
          Kickoff-Call buchen <ArrowRight className="size-3.5" aria-hidden />
        </a>
      </p>
    </>
  );
}

function StepBody({
  step,
  onboarding: o,
  projekt,
  onDirtyChange,
  goTo,
  bestaetigung: [bestaetigt, setBestaetigt],
}: {
  step: OnboardingStepKey;
  onboarding: Onboarding;
  projekt: KundeProjekt;
  onDirtyChange: (dirty: boolean) => void;
  goTo: (key: OnboardingStepKey) => void;
  bestaetigung: ReturnType<typeof useZaehlerBestaetigt>;
}) {
  switch (step) {
    case "basisdaten":
      return (
        <SchrittBasisdaten
          projekt={projekt}
          onDirtyChange={onDirtyChange}
          onSaved={(p) => {
            o.setProjekt(p);
            notifyProjektSaved();
          }}
        />
      );
    case "zaehler":
      return (
        <SchrittZaehler
          projektId={projekt.id}
          zaehler={o.zaehler}
          onChange={o.setZaehler}
          onRetry={o.reload}
          bestaetigt={bestaetigt}
          onBestaetigtChange={setBestaetigt}
        />
      );
    case "vertraege":
      return <SchrittVertraege projekt={projekt} onChanged={o.refreshVertraege} />;
    case "installation":
      return <SchrittInstallation projektId={projekt.id} installation={o.installation} onChange={o.setInstallation} onRetry={o.reload} />;
    case "portal":
      return <SchrittPortal onMieterwechsel={() => goTo("vertraege")} />;
  }
}

/** The browser's own prompt when the tab is closed or reloaded with unsaved edits. */
function useLeaveWarning(dirty: React.RefObject<boolean>) {
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

/** A new step starts at the top of the scrolling content area and re-reads the contracts step 3 may have changed. */
function useOnStepChange(step: OnboardingStepKey, refreshVertraege: () => void) {
  const refresh = useRef(refreshVertraege);
  refresh.current = refreshVertraege;
  const first = useRef(true);
  useEffect(() => {
    document.querySelector("main")?.scrollTo({ top: 0 });
    if (first.current) {
      first.current = false;
      return;
    }
    refresh.current();
  }, [step]);
}
