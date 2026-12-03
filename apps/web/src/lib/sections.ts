import { ONBOARDING_STEPS, type OnboardingStepKey, type SectionKey } from "@d4d/shared";

export const stepHref = (key: OnboardingStepKey) => `/meine-daten/${key}`;

export const stepFromSlug = (slug: string): OnboardingStepKey | undefined => ONBOARDING_STEPS.find((s) => s.key === slug)?.key;

/** 1-based, as in "/meine-daten?schritt=2". */
export const stepFromNumber = (n: number): OnboardingStepKey | undefined => ONBOARDING_STEPS[n - 1]?.key;

/** The old "Meine Daten" sections now live inside the onboarding step that replaced them. */
const STEP_OF_SECTION: Record<SectionKey, OnboardingStepKey> = {
  basisdaten: "basisdaten",
  steuer: "basisdaten",
  bemerkung: "basisdaten",
  mieter: "zaehler",
  weitereZaehler: "zaehler",
  preise: "vertraege",
};

export const sectionHref = (key: SectionKey) => stepHref(STEP_OF_SECTION[key]);

/** Slugs of the old section pages, so bookmarks and links in other pages keep working. */
const LEGACY_SLUG: Record<string, OnboardingStepKey> = {
  steuer: "basisdaten",
  bemerkung: "basisdaten",
  mieter: "zaehler",
  "weitere-zaehler": "zaehler",
  preise: "vertraege",
};

export const stepFromLegacySlug = (slug: string): OnboardingStepKey | undefined => LEGACY_SLUG[slug];
