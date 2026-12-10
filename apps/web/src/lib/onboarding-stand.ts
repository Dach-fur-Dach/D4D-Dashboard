"use client";

import {
  ONBOARDING_STEPS,
  basisdatenSchema,
  steuerSchema,
  isAdminProjekt,
  isPortalUnlocked,
  stepState,
  type Installation,
  type KundeProjekt,
  type OnboardingStepKey,
  type OnboardingStand,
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

const BASISDATEN_TEIL: Record<string, string> = { objektadresse: "Objektadresse", kontakt: "Kontakt", rechnungsadresse: "Rechnungsadresse" };

/** What keeps a step "offen", in the landlord's words, so the step says what is left to do. Empty once the step is done. */
export function offenePunkte(
  step: OnboardingStepKey,
  stand: Omit<OnboardingStand, "zaehler"> & { zaehler: Pick<ZaehlerDaten, "id" | "mieterstrom" | "bezeichnung">[] },
): string[] {
  const mieterstrom = stand.zaehler.filter((z) => z.mieterstrom);
  switch (step) {
    case "basisdaten": {
      const basis = basisdatenSchema.safeParse(stand.basisdaten);
      const teile = basis.success ? [] : [...new Set(basis.error.issues.map((i) => BASISDATEN_TEIL[String(i.path[0])]).filter(Boolean))];
      const steuerOk = stand.steuer.umsatzsteuerpflichtig !== null && steuerSchema.safeParse({ ...stand.steuer, reststromtarif: null }).success;
      return [...(teile.length ? [`Bitte vervollständigen: ${teile.join(", ")}.`] : []), ...(steuerOk ? [] : ["Bitte ergänzen Sie die steuerlichen Angaben."])];
    }
    case "zaehler":
      return mieterstrom.length ? [] : ["Erfassen Sie mindestens einen Zähler für den Mieterstrom."];
    case "vertraege": {
      if (mieterstrom.length === 0) return ["Erfassen Sie zuerst in Schritt 2 die Zähler für den Mieterstrom."];
      const unterschrieben = new Set(stand.vertraege.filter((v) => v.bis === null && v.status === "unterschrieben").map((v) => v.zaehlerId));
      const fehlt = mieterstrom.filter((z) => !unterschrieben.has(z.id)).map((z) => z.bezeichnung);
      return fehlt.length
        ? [`Noch ohne unterschriebenen Vertrag: ${fehlt.join(", ")}. Setzen Sie den Status auf „Unterschrieben“ und speichern Sie.`]
        : [];
    }
    case "installation":
      return stand.installationStatus === "abgeschlossen" ? [] : ["Dach für Dach schließt diesen Schritt ab, sobald die Installation geprüft ist."];
    case "portal": {
      const states = stepState(stand);
      const frueherOffen = ONBOARDING_STEPS.filter((s) => s.key !== "portal" && states[s.key] === "offen").map((s) => s.label);
      if (frueherOffen.length) return [`Dieser Schritt folgt, sobald diese Schritte erledigt sind: ${frueherOffen.join(", ")}.`];
      return stand.portalFreigeschaltet ? [] : ["Dach für Dach schaltet das Kundenportal frei, sobald alles bereit ist."];
    }
  }
}
