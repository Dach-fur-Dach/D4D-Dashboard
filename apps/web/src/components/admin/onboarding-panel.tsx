"use client";

import { ListChecks } from "lucide-react";
import { ONBOARDING_STEPS, type OnboardingStepKey } from "@d4d/shared";
import { erledigtCount, naechsterSchritt, type OnboardingStates } from "@/lib/onboarding-stand";
import { Stepper } from "@/components/ui/stepper";
import { AdminPanel } from "./admin-panel";

/** Where each step's data is edited on this page. */
const ANKER: Record<OnboardingStepKey, string> = {
  basisdaten: "section-basisdaten",
  zaehler: "zaehler",
  vertraege: "vertraege",
  installation: "installation",
  portal: "vertragsstatus",
};

const springeZu = (key: string) => document.getElementById(ANKER[key as OnboardingStepKey])?.scrollIntoView({ behavior: "smooth", block: "start" });

/** The landlord's five onboarding steps as D4D sees them. Every state is derived from the data below; a step jumps to its panel. */
export function OnboardingPanel({ states }: { states: OnboardingStates }) {
  const steps = ONBOARDING_STEPS.map((s) => ({ key: s.key, label: s.label, state: states[s.key] }));
  return (
    <AdminPanel
      id="onboarding"
      icon={ListChecks}
      title="Onboarding des Vermieters"
      description={`${erledigtCount(states)} von ${ONBOARDING_STEPS.length} Schritten erledigt. Die Schritte ergeben sich aus den Daten auf dieser Seite.`}
    >
      <Stepper steps={steps} current={naechsterSchritt(states).key} onSelect={springeZu} />
    </AdminPanel>
  );
}
