"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { StepStatePill, type StepState } from "@/components/ui/step-state-pill";

export type { StepState };

export interface StepperStep {
  key: string;
  label: string;
  state: StepState;
}

interface StepperProps {
  steps: StepperStep[];
  current: string;
  onSelect?: (key: string) => void;
}

type Phase = "done" | "next" | "upcoming";

/** Onboarding progress: a circle per step (check when done, ring on the next open one), one line and a segment bar in narrow containers. */
export function Stepper({ steps, current, onSelect }: StepperProps) {
  const currentIndex = Math.max(
    0,
    steps.findIndex((s) => s.key === current),
  );
  const nextKey = steps.find((s) => s.state !== "erledigt")?.key;
  const phaseOf = (s: StepperStep): Phase => (s.state === "erledigt" ? "done" : s.key === nextKey ? "next" : "upcoming");
  return (
    <nav aria-label="Fortschritt" className="@container">
      <CompactStepper steps={steps} currentIndex={currentIndex} />
      <ol className="hidden @3xl:grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((step, i) => (
          <li key={step.key} className="relative flex flex-col items-center px-2 text-center">
            {i < steps.length - 1 && <Connector done={step.state === "erledigt" && steps[i + 1].state === "erledigt"} />}
            <StepButton step={step} index={i} phase={phaseOf(step)} isCurrent={i === currentIndex} onSelect={onSelect} />
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Connector({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden
      className={cn("absolute top-5 h-0.5 rounded-full", done ? "bg-brand" : "bg-line")}
      style={{ left: "calc(50% + 28px)", right: "calc(-50% + 28px)" }}
    />
  );
}

function StepButton({ step, index, phase, isCurrent, onSelect }: { step: StepperStep; index: number; phase: Phase; isCurrent: boolean; onSelect?: (key: string) => void }) {
  const content = (
    <>
      <StepCircle number={index + 1} phase={phase} />
      <span className={cn("mt-3 text-[14px] leading-5 xl:text-[15px]", isCurrent ? "font-semibold text-ink" : "font-medium text-ink-soft")}>{step.label}</span>
    </>
  );
  const className = "flex flex-col items-center rounded-md px-2 py-1";
  if (!onSelect) {
    return (
      <div className={className} aria-current={isCurrent ? "step" : undefined}>
        {content}
      </div>
    );
  }
  return (
    <button type="button" onClick={() => onSelect(step.key)} aria-current={isCurrent ? "step" : undefined} className={cn(className, "cursor-pointer hover:bg-surface-grau")}>
      {content}
    </button>
  );
}

function StepCircle({ number, phase }: { number: number; phase: Phase }) {
  return (
    <span
      className={cn(
        "relative z-10 flex size-10 items-center justify-center rounded-full text-[15px] font-medium tabular-nums",
        phase === "done" && "bg-brand text-on-brand",
        phase === "next" && "bg-surface text-brand-ink shadow-[inset_0_0_0_2px_var(--brand)]",
        phase === "upcoming" && "bg-surface text-ink-muted shadow-[inset_0_0_0_1px_var(--line-strong)]",
      )}
    >
      {phase === "done" ? <Check className="size-5" strokeWidth={2.25} aria-label="erledigt" /> : number}
    </span>
  );
}

function CompactStepper({ steps, currentIndex }: { steps: StepperStep[]; currentIndex: number }) {
  const step = steps[currentIndex];
  if (!step) return null;
  return (
    <div className="@3xl:hidden">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[14px] leading-5">
          <span className="text-ink-muted">
            {currentIndex + 1} von {steps.length}:
          </span>{" "}
          <span className="font-medium">{step.label}</span>
        </p>
        <StepStatePill state={step.state} />
      </div>
      <div className="mt-2.5 flex gap-1" aria-hidden>
        {steps.map((s, i) => (
          <span key={s.key} className={cn("h-1.5 flex-1 rounded-full", s.state === "erledigt" ? "bg-brand" : i === currentIndex ? "bg-ink" : "bg-line")} />
        ))}
      </div>
    </div>
  );
}
