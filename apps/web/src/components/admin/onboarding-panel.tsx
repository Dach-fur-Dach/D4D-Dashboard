"use client";

import { ListChecks } from "lucide-react";
import { ONBOARDING_STEPS } from "@d4d/shared";
import { erledigtCount, naechsterSchritt, type OnboardingStates } from "@/lib/onboarding-stand";
import { Stepper } from "@/components/ui/stepper";
import { AdminPanel } from "./admin-panel";

/** The landlord's five onboarding steps as D4D sees them. Read-only: every state is derived from the data below. */
export function OnboardingPanel({ states }: { states: OnboardingStates }) {
  const steps = ONBOARDING_STEPS.map((s) => ({ key: s.key, label: s.label, state: states[s.key] }));
  return (
    <AdminPanel
      id="onboarding"
      icon={ListChecks}
      title="Onboarding des Vermieters"
      description={`${erledigtCount(states)} von ${ONBOARDING_STEPS.length} Schritten erledigt. Die Schritte ergeben sich aus den Daten auf dieser Seite.`}
    >
      <Stepper steps={steps} current={naechsterSchritt(states).key} />
    </AdminPanel>
  );
}
