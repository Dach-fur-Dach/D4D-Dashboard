import { ApiError } from "./errors";
import type { Api } from "./index";

type OnboardingApi = Pick<Api, "zaehler" | "belegungen" | "stromvertraege" | "konditionen" | "installation">;

async function notYet(): Promise<never> {
  throw new ApiError("forbidden", "Diese Funktion ist noch nicht verfügbar.");
}

/**
 * Placeholder for the onboarding methods until the mock and HTTP implementations land (docs/DECISIONS.md 2026-12-03).
 * Both `mockApi` and `httpApi` spread it, so the contract compiles while every call fails visibly.
 */
export const onboardingNotAvailable: OnboardingApi = {
  zaehler: { list: notYet, create: notYet, update: notYet, remove: notYet },
  belegungen: { list: notYet, create: notYet, update: notYet, beenden: notYet, mieterwechsel: notYet },
  stromvertraege: { list: notYet, create: notYet, update: notYet },
  konditionen: { get: notYet, save: notYet },
  installation: { get: notYet, save: notYet, melden: notYet, setStatus: notYet },
};
