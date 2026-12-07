"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  stepState,
  type Installation,
  type KundeProjekt,
  type OnboardingStepKey,
  type OnboardingStepState,
  type Stromvertrag,
  type ZaehlerDaten,
} from "@d4d/shared";
import { api } from "@/lib/api";

/** One resource of a step: it may fail on its own without taking the whole onboarding down. */
export interface Teil<T> {
  data?: T;
  error?: string;
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : "Unbekannter Fehler");

function settle<T>(p: Promise<T>): Promise<Teil<T>> {
  return p.then(
    (data) => ({ data }),
    (e: unknown) => ({ error: errorText(e) }),
  );
}

/**
 * Loads everything the five steps derive their state from. Mount it under `key={activeProjektId}` so a building switch
 * starts from scratch.
 */
export function useOnboarding(activeId: string | undefined) {
  const [projekt, setProjekt] = useState<KundeProjekt>();
  const [projektError, setProjektError] = useState<string>();
  const [zaehler, setZaehlerTeil] = useState<Teil<ZaehlerDaten[]>>({});
  const [vertraege, setVertraege] = useState<Teil<Stromvertrag[]>>({});
  const [installation, setInstallationTeil] = useState<Teil<Installation>>({});
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    setProjektError(undefined);
    api.projekte.mine(activeId).then(
      async (p) => {
        if (!live) return;
        setProjekt(p);
        const [z, v, i] = await Promise.all([settle(api.zaehler.list(p.id)), settle(api.stromvertraege.list(p.id)), settle(api.installation.get(p.id))]);
        if (!live) return;
        setZaehlerTeil(z);
        setVertraege(v);
        setInstallationTeil(i);
      },
      (e: unknown) => live && setProjektError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [activeId, tick]);

  const projektId = projekt?.id;

  /** Step 3 edits contracts in its own component, so the stepper re-reads them when the step changes. */
  const refreshVertraege = useCallback(() => {
    if (projektId) void settle(api.stromvertraege.list(projektId)).then(setVertraege);
  }, [projektId]);

  const states = useMemo((): Record<OnboardingStepKey, OnboardingStepState> | undefined => {
    if (!projekt) return undefined;
    return stepState({
      basisdaten: projekt.basisdaten,
      steuer: projekt.steuer,
      zaehler: zaehler.data ?? [],
      vertraege: vertraege.data ?? [],
      installationStatus: installation.data?.status ?? null,
      portalFreigeschaltet: projekt.portalFreigeschaltet,
    });
  }, [projekt, zaehler.data, vertraege.data, installation.data]);

  return {
    projekt,
    projektError,
    zaehler,
    vertraege,
    installation,
    states,
    setProjekt,
    setZaehler: useCallback((list: ZaehlerDaten[]) => setZaehlerTeil({ data: list }), []),
    setInstallation: useCallback((i: Installation) => setInstallationTeil({ data: i }), []),
    refreshVertraege,
    reload: useCallback(() => setTick((t) => t + 1), []),
  };
}
