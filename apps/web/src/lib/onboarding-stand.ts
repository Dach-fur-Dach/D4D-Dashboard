"use client";

import {
  ONBOARDING_STEPS,
  isAdminProjekt,
  isPortalUnlocked,
  stepState,
  type Installation,
  type KundeProjekt,
  type OnboardingStepKey,
  type OnboardingStepState,
  type Projekt,
  type Stromvertrag,
  type ZaehlerDaten,
} from "@d4d/shared";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";

export type OnboardingStates = Record<OnboardingStepKey, OnboardingStepState>;

export interface OnboardingDaten {
  zaehler: ZaehlerDaten[];
  vertraege: Stromvertrag[];
  installation: Installation;
}

/** Where the landlord edits one onboarding step. */
export const onboardingHref = (key: OnboardingStepKey) => `/meine-daten/${key}`;

/** Loads the rows the five step states are derived from. */
export function useOnboardingDaten(projektId: string | undefined) {
  return useAsync<OnboardingDaten | undefined>(
    async () => {
      if (!projektId) return undefined;
      const [zaehler, vertraege, installation] = await Promise.all([
        api.zaehler.list(projektId),
        api.stromvertraege.list(projektId),
        api.installation.get(projektId),
      ]);
      return { zaehler, vertraege, installation };
    },
    [projektId],
  );
}

export function onboardingStates(projekt: Projekt | KundeProjekt, daten: OnboardingDaten): OnboardingStates {
  return stepState({
    basisdaten: projekt.basisdaten,
    steuer: projekt.steuer,
    zaehler: daten.zaehler,
    vertraege: daten.vertraege,
    installationStatus: daten.installation.status,
    portalFreigeschaltet: isAdminProjekt(projekt) ? isPortalUnlocked(projekt.vertragsstatus) : projekt.portalFreigeschaltet,
  });
}

export const erledigtCount = (states: OnboardingStates) => ONBOARDING_STEPS.filter((s) => states[s.key] === "erledigt").length;

/** The first step that is still open, or the last step once everything is done. */
export function naechsterSchritt(states: OnboardingStates) {
  return ONBOARDING_STEPS.find((s) => states[s.key] === "offen") ?? ONBOARDING_STEPS[ONBOARDING_STEPS.length - 1];
}
