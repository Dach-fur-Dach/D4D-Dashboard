import { SECTION_KEYS, type SectionKey } from "@d4d/shared";

const SLUG: Record<SectionKey, string> = {
  basisdaten: "basisdaten",
  mieter: "mieter",
  weitereZaehler: "weitere-zaehler",
  preise: "preise",
  steuer: "steuer",
  bemerkung: "bemerkung",
};

export const sectionHref = (key: SectionKey) => `/meine-daten/${SLUG[key]}`;

export const sectionFromSlug = (slug: string): SectionKey | undefined => SECTION_KEYS.find((k) => SLUG[k] === slug);
