import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Roles and session                                                   */
/* ------------------------------------------------------------------ */

export const ROLES = ["kunde", "admin"] as const;
export type Role = (typeof ROLES)[number];

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  mfaEnabled: boolean;
}

/* ------------------------------------------------------------------ */
/* Vertragsstatus                                                      */
/* ------------------------------------------------------------------ */

export const VERTRAGSSTATUS = [
  "beauftragung",
  "kickoff",
  "mieterstromvertraege",
  "installation",
  "kundenportal",
  "jahresabrechnung",
] as const;
export type Vertragsstatus = (typeof VERTRAGSSTATUS)[number];

export const VERTRAGSSTATUS_LABEL: Record<Vertragsstatus, string> = {
  beauftragung: "Beauftragung",
  kickoff: "Kickoff Call",
  mieterstromvertraege: "Mieterstromverträge",
  installation: "Installation",
  kundenportal: "Kundenportal",
  jahresabrechnung: "Jahresabrechnung",
};

/* ------------------------------------------------------------------ */
/* Section schemas (validation = what a save must satisfy)             */
/* ------------------------------------------------------------------ */

const required = (msg: string) => z.string().trim().min(1, msg);
const dateOrEmpty = z.union([
  z.literal(""),
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Gültiges Datum angeben"),
]);
const num = (label: string) =>
  z
    .number({ required_error: `${label} angeben`, invalid_type_error: `${label} angeben` })
    .min(0, "Wert darf nicht negativ sein");

export const adresseSchema = z.object({
  strasse: required("Straße angeben"),
  hausnummer: required("Hausnummer angeben"),
  plz: z.string().trim().regex(/^\d{5}$/, "Fünfstellige PLZ angeben"),
  ort: required("Ort angeben"),
});
export type Adresse = z.infer<typeof adresseSchema>;

export const basisdatenSchema = z.object({
  objektadresse: adresseSchema,
  kontakt: z.object({
    vorname: required("Vorname angeben"),
    nachname: required("Nachname angeben"),
    email: z.string().trim().email("Gültige E-Mail-Adresse angeben"),
    telefon: required("Telefonnummer angeben"),
  }),
  rechnungsadresse: adresseSchema,
});
export type Basisdaten = z.infer<typeof basisdatenSchema>;

export const zaehlerSchema = z.object({
  zaehlertyp: required("Zählertyp angeben"),
  nummerAlt: z.string().trim(),
  nummerNeu: z.string().trim(),
  einbaudatum: dateOrEmpty,
});
export type Zaehler = z.infer<typeof zaehlerSchema>;

export const mieterSchema = z.object({
  id: z.string(),
  vorname: required("Vorname angeben"),
  name: required("Name angeben"),
  wohnung: required("Wohnung angeben"),
  rechnungsadresse: z.string().trim(),
  zaehler: zaehlerSchema,
});
export type Mieter = z.infer<typeof mieterSchema>;
export const mieterSectionSchema = z.object({ mieter: z.array(mieterSchema) });
export type MieterSection = z.infer<typeof mieterSectionSchema>;

export const ZAEHLER_ARTEN = ["Allgemeinstrom", "Wärmepumpe", "PV-Erzeugung", "Summenzähler"] as const;
export type ZaehlerArt = (typeof ZAEHLER_ARTEN)[number];

export const weitererZaehlerSchema = z.object({
  id: z.string(),
  art: z.enum(ZAEHLER_ARTEN, { errorMap: () => ({ message: "Art des Zählers wählen" }) }),
  nummer: required("Zählernummer angeben"),
  einbaudatum: dateOrEmpty,
});
export type WeitererZaehler = z.infer<typeof weitererZaehlerSchema>;
export const weitereZaehlerSectionSchema = z.object({ zaehler: z.array(weitererZaehlerSchema) });
export type WeitereZaehlerSection = z.infer<typeof weitereZaehlerSectionSchema>;

export const preiseSchema = z.object({
  arbeitspreisPv: num("Arbeitspreis PV-Strom"),
  arbeitspreisReststrom: num("Arbeitspreis Reststrom"),
  grundgebuehr: num("Grundgebühr"),
  startdatum: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Startdatum angeben"),
});
/**
 * The Projekt's standard prices in ct/kWh plus the start date. Stored values may be unfilled (null / ""); the schema above
 * is what a save must satisfy. No Abschlag: it belongs to each Stromvertrag (decided 2026-12-03).
 */
export interface Preise {
  arbeitspreisPv: number | null;
  arbeitspreisReststrom: number | null;
  grundgebuehr: number | null;
  startdatum: string;
}

export const MAX_RESTSTROMTARIF_BYTES = 5 * 1024 * 1024;

export const reststromtarifSchema = z.object({
  name: z.string(),
  size: z.number().int().nonnegative().max(MAX_RESTSTROMTARIF_BYTES, "Datei ist größer als 5 MB"),
  uploadedAt: z.string(),
});
export type Reststromtarif = z.infer<typeof reststromtarifSchema>;

export const steuerSchema = z
  .object({
    /** Null: not stated yet. Billing readiness stays open until it is. */
    umsatzsteuerpflichtig: z.boolean().nullable(),
    ustId: z.string().trim(),
    reststromtarif: reststromtarifSchema.nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.umsatzsteuerpflichtig && !/^DE\d{9}$/.test(v.ustId.replace(/\s/g, ""))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ustId"],
        message: "USt-ID im Format DE123456789 angeben",
      });
    }
  });
export type Steuer = z.infer<typeof steuerSchema>;

export const bemerkungKundeSchema = z.object({ kundeNotiz: z.string().max(2000, "Maximal 2000 Zeichen") }).strict();
export const bemerkungAdminSchema = z.object({
  kundeNotiz: z.string().max(2000, "Maximal 2000 Zeichen"),
  interneNotiz: z.string().max(4000, "Maximal 4000 Zeichen"),
});

/* ------------------------------------------------------------------ */
/* Projekt                                                             */
/* ------------------------------------------------------------------ */

export interface Projekt {
  id: string;
  ownerUserId: string;
  /** Null until D4D sets it: imported projects may arrive without one (decided 2026-11-18). */
  vertragsstatus: Vertragsstatus | null;
  basisdaten: Basisdaten;
  mieter: Mieter[];
  weitereZaehler: WeitererZaehler[];
  preise: Preise;
  steuer: Steuer;
  bemerkung: { kundeNotiz: string; interneNotiz: string };
  updatedAt: string;
}

/**
 * What a kunde session may ever receive: no interneNotiz, built by allowlist. `vertragsstatus` here is only the journey
 * step the Dashboard shows (the API sends a step number, not the status); `portalFreigeschaltet` gates the sections.
 */
export type KundeProjekt = Omit<Projekt, "bemerkung"> & { bemerkung: { kundeNotiz: string }; portalFreigeschaltet: boolean };

export function toKundeView(p: Projekt): KundeProjekt {
  return {
    id: p.id,
    ownerUserId: p.ownerUserId,
    vertragsstatus: p.vertragsstatus,
    basisdaten: p.basisdaten,
    mieter: p.mieter,
    weitereZaehler: p.weitereZaehler,
    preise: p.preise,
    steuer: p.steuer,
    bemerkung: { kundeNotiz: p.bemerkung.kundeNotiz },
    updatedAt: p.updatedAt,
    portalFreigeschaltet: isPortalUnlocked(p.vertragsstatus),
  };
}

export function isAdminProjekt(p: Projekt | KundeProjekt): p is Projekt {
  return "interneNotiz" in p.bemerkung;
}

/* ------------------------------------------------------------------ */
/* Sections registry                                                   */
/* ------------------------------------------------------------------ */

export const SECTION_KEYS = ["basisdaten", "mieter", "weitereZaehler", "preise", "steuer", "bemerkung"] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export const SECTION_LABEL: Record<SectionKey, string> = {
  basisdaten: "Basisdaten",
  mieter: "Mieter & Zähler",
  weitereZaehler: "Weitere Zähler",
  preise: "Preise",
  steuer: "Steuerliche Angaben",
  bemerkung: "Bemerkungen",
};

export interface SectionPayloads {
  basisdaten: Basisdaten;
  mieter: MieterSection;
  weitereZaehler: WeitereZaehlerSection;
  preise: Preise;
  steuer: Steuer;
  bemerkung: { kundeNotiz: string; interneNotiz?: string };
}

export function sectionSchemaFor(role: Role, key: SectionKey): z.ZodTypeAny {
  switch (key) {
    case "basisdaten":
      return basisdatenSchema;
    case "mieter":
      return mieterSectionSchema;
    case "weitereZaehler":
      return weitereZaehlerSectionSchema;
    case "preise":
      return preiseSchema;
    case "steuer":
      return steuerSchema;
    case "bemerkung":
      return role === "admin" ? bemerkungAdminSchema : bemerkungKundeSchema;
  }
}

export function sectionData(p: Projekt | KundeProjekt, key: SectionKey): unknown {
  switch (key) {
    case "mieter":
      return { mieter: p.mieter };
    case "weitereZaehler":
      return { zaehler: p.weitereZaehler };
    default:
      return p[key];
  }
}

/* ------------------------------------------------------------------ */
/* Completion progress                                                 */
/* ------------------------------------------------------------------ */

export type SectionState = "complete" | "incomplete" | "optional";

/** Completeness is judged on the last saved data, not on unsaved edits. */
export function sectionState(p: Projekt | KundeProjekt, key: SectionKey): SectionState {
  if (key === "weitereZaehler" || key === "bemerkung") return "optional";
  if (key === "mieter" && p.mieter.length === 0) return "incomplete";
  return sectionSchemaFor("kunde", key).safeParse(sectionData(p, key)).success ? "complete" : "incomplete";
}

export interface ProjektProgress {
  /** Sections that must be complete (optional sections are not counted). */
  required: number;
  complete: number;
  open: SectionKey[];
}

export function projektProgress(p: Projekt | KundeProjekt): ProjektProgress {
  const required = SECTION_KEYS.filter((k) => sectionState(p, k) !== "optional");
  const open = required.filter((k) => sectionState(p, k) === "incomplete");
  return { required: required.length, complete: required.length - open.length, open };
}

/** One entry of a landlord's project list (a landlord can own several buildings). */
export interface ProjektSummary {
  id: string;
  objekt: string;
  vertragsstatus: Vertragsstatus | null;
  portalFreigeschaltet: boolean;
  progress: ProjektProgress;
}

/** Dashboard, Immobilien, Wohneinheiten, Abrechnung, Zähler and Reststrom open with the portal access step. */
export function isPortalUnlocked(status: Vertragsstatus | null): boolean {
  return status !== null && VERTRAGSSTATUS.indexOf(status) >= VERTRAGSSTATUS.indexOf("kundenportal");
}

/* ------------------------------------------------------------------ */
/* Abrechnungsbereitschaft (admin only)                                */
/* ------------------------------------------------------------------ */

export const BEREITSCHAFT_CHECK_KEYS = [
  "vertragsstatus",
  "preise",
  "reststrom",
  "netz",
  "unterschrift",
  "summenzaehler",
  "wohnungZaehler",
  "wohnungVertrag",
  "doppelteWohnungen",
  "meloMalo",
  "abrechnungsluecken",
  "steuer",
] as const;
export type BereitschaftCheckKey = (typeof BEREITSCHAFT_CHECK_KEYS)[number];

/** Where an admin fixes a check: a section of the admin detail page, the Vertragsstatus panel, or nowhere yet. */
export type BereitschaftSection = SectionKey | "vertragsstatus" | null;

/** A blocker check that fails is "offen" and keeps the Projekt from billing; a non-blocker that fails is a "warnung". */
export const BEREITSCHAFT_CHECKS: Record<BereitschaftCheckKey, { label: string; blocker: boolean; section: BereitschaftSection }> = {
  vertragsstatus: { label: "Vertragsstatus", blocker: true, section: "vertragsstatus" },
  preise: { label: "Preise und Abschlag", blocker: true, section: "preise" },
  reststrom: { label: "Reststromanbieter und Tarif", blocker: true, section: "preise" },
  netz: { label: "Netzbetreiber, Messstellenbetreiber, Startdatum", blocker: true, section: "basisdaten" },
  unterschrift: { label: "Unterschriebener Auftrag", blocker: true, section: "vertragsstatus" },
  summenzaehler: { label: "Summenzähler", blocker: true, section: "weitereZaehler" },
  wohnungZaehler: { label: "Zähler je Wohneinheit", blocker: true, section: "mieter" },
  wohnungVertrag: { label: "Stromvertrag je Wohneinheit", blocker: true, section: "mieter" },
  doppelteWohnungen: { label: "Doppelte Wohneinheiten", blocker: true, section: "mieter" },
  meloMalo: { label: "MeLo und MaLo", blocker: false, section: "mieter" },
  abrechnungsluecken: { label: "Lücken in den Abrechnungen", blocker: false, section: null },
  steuer: { label: "Steuerliche Angaben", blocker: false, section: "steuer" },
};

export const bereitschaftCheckSchema = z.object({
  key: z.enum(BEREITSCHAFT_CHECK_KEYS),
  label: z.string(),
  status: z.enum(["ok", "offen", "warnung"]),
  detail: z.string(),
  section: z.enum([...SECTION_KEYS, "vertragsstatus"]).nullable(),
});
export type BereitschaftCheck = z.infer<typeof bereitschaftCheckSchema>;

/** The badge in the admin Projekt list: "bereit" once no blocker is open. Warnungen never block. */
export const bereitschaftSummarySchema = z.object({
  status: z.enum(["bereit", "offen"]),
  offeneBlocker: z.number().int().nonnegative(),
  warnungen: z.number().int().nonnegative(),
});
export type BereitschaftSummary = z.infer<typeof bereitschaftSummarySchema>;

export const abrechnungsbereitschaftSchema = bereitschaftSummarySchema.extend({
  projektId: z.string(),
  checks: z.array(bereitschaftCheckSchema),
});
export type Abrechnungsbereitschaft = z.infer<typeof abrechnungsbereitschaftSchema>;

export function summarizeBereitschaft(checks: Pick<BereitschaftCheck, "status">[]): BereitschaftSummary {
  const offeneBlocker = checks.filter((c) => c.status === "offen").length;
  const warnungen = checks.filter((c) => c.status === "warnung").length;
  return { status: offeneBlocker === 0 ? "bereit" : "offen", offeneBlocker, warnungen };
}

/* ------------------------------------------------------------------ */
/* Onboarding model: Zähler, Belegung, Stromvertrag (decided 2026-12-03) */
/* ------------------------------------------------------------------ */
/*
 * Chain: Kunde -> Projekt -> Zähler -> Belegung (tenant, von/bis) -> Stromvertrag (von/bis).
 * Prices in this section are EUR per kWh and EUR per month, exactly as the API stores them. The older section model
 * above (Preise) shows ct/kWh; convert only for display.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Gültiges Datum angeben");
/** Mirrors MAX_EUR_PER_KWH in the database: catches ct/kWh typed into a EUR/kWh field. */
const eurPerKwh = (label: string) =>
  num(label).max(2, "Preis in EUR pro kWh angeben, nicht in Cent");
const euroBetrag = (label: string) => num(label).max(1_000_000, "Wert ist zu groß");

/* ---------- Zähler ---------- */

/** What a meter measures. "unterzaehler" is a Wohnung's meter and points at that Wohnung. */
export const ZAEHLER_ART_KEYS = ["unterzaehler", "allgemeinstrom", "waermepumpe", "pv_erzeugung", "summenzaehler"] as const;
export type ZaehlerArtKey = (typeof ZAEHLER_ART_KEYS)[number];
/** The kinds a landlord picks in step 2. PV-Erzeugung and Summenzähler stay with D4D (decided 2026-12-10). */
export const ZAEHLER_ART_VERMIETER = ["unterzaehler", "allgemeinstrom", "waermepumpe"] as const satisfies readonly ZaehlerArtKey[];
export const ZAEHLER_ART_LABEL: Record<ZaehlerArtKey, string> = {
  unterzaehler: "Wohnung",
  allgemeinstrom: "Allgemeinstrom",
  waermepumpe: "Wärmepumpe",
  pv_erzeugung: "PV-Erzeugung",
  summenzaehler: "Summenzähler",
};

export interface WohnungDaten {
  id: string;
  projektId: string;
  bezeichnung: string;
}
export const wohnungInputSchema = z.object({ bezeichnung: required("Bezeichnung der Wohnung angeben").max(100, "Maximal 100 Zeichen") });
export type WohnungInput = z.infer<typeof wohnungInputSchema>;

/** Hardware type only, never the usage (briefing 2026-12-03). */
export const ZAEHLER_BAUARTEN = ["ehz", "drei_punkt", "hutschiene"] as const;
export type ZaehlerBauart = (typeof ZAEHLER_BAUARTEN)[number];
export const ZAEHLER_BAUART_LABEL: Record<ZaehlerBauart, string> = {
  ehz: "eHZ (Stecktechnik)",
  drei_punkt: "3-Punkt",
  hutschiene: "Hutschienenzähler",
};

/** One meter as the API returns it, to kunde and admin alike. The D4D number and MeLo are read-only for a kunde. */
export interface ZaehlerDaten {
  id: string;
  projektId: string;
  bezeichnung: string;
  bauart: ZaehlerBauart | null;
  zaehlernummerAlt: string | null;
  zaehlernummerD4d: string | null;
  mieterstrom: boolean;
  art: ZaehlerArtKey | null;
  wohnungId: string | null;
  einbaudatum: string | null;
  lageZaehlerschrank: string | null;
  melo: string | null;
  malo: string | null;
}

/** Onboarding step 2: what the landlord enters per meter. An empty old number means "not known yet". */
export const zaehlerKundeInputSchema = z.object({
  bezeichnung: required("Bezeichnung angeben").max(100, "Maximal 100 Zeichen"),
  bauart: z.enum(ZAEHLER_BAUARTEN).nullable(),
  zaehlernummerAlt: z.string().trim().max(50, "Maximal 50 Zeichen"),
  mieterstrom: z.boolean(),
  /** Left out when the meter already has a kind only D4D sets. */
  art: z.enum(ZAEHLER_ART_VERMIETER).nullable().optional(),
  /** Set only for art "unterzaehler". Left out by the admin form, which does not change it. */
  wohnungId: z.string().nullable().optional(),
});
export type ZaehlerKundeInput = z.infer<typeof zaehlerKundeInputSchema>;

/** D4D staff also set the internal fields. Empty strings clear a field. */
export const zaehlerAdminInputSchema = zaehlerKundeInputSchema.extend({
  art: z.enum(ZAEHLER_ART_KEYS).nullable(),
  zaehlernummerD4d: z.string().trim().max(50, "Maximal 50 Zeichen"),
  einbaudatum: dateOrEmpty,
  lageZaehlerschrank: z.string().trim().max(200, "Maximal 200 Zeichen"),
  melo: z.string().trim().refine((v) => v === "" || /^[A-Z]{2}[A-Z0-9]{31}$/.test(v), "MeLo mit 33 Zeichen angeben"),
  malo: z.string().trim().refine((v) => v === "" || /^\d{11}$/.test(v), "MaLo mit 11 Ziffern angeben"),
});
export type ZaehlerAdminInput = z.infer<typeof zaehlerAdminInputSchema>;

/* ---------- Belegung (tenant history of a Zähler) ---------- */

export interface Belegung {
  id: string;
  zaehlerId: string;
  /** Names may be missing on rows moved from imported contracts. */
  vorname: string | null;
  nachname: string | null;
  email: string | null;
  rechnungsadresse: string | null;
  von: string | null;
  /** Null while the tenant still lives there. */
  bis: string | null;
  anonymisiert: boolean;
}

export const belegungInputSchema = z.object({
  vorname: required("Vorname angeben").max(100, "Maximal 100 Zeichen"),
  nachname: required("Nachname angeben").max(100, "Maximal 100 Zeichen"),
  email: z.union([z.literal(""), z.string().trim().email("Gültige E-Mail-Adresse angeben")]),
  rechnungsadresse: z.string().trim().max(300, "Maximal 300 Zeichen"),
  von: isoDate,
});
export type BelegungInput = z.infer<typeof belegungInputSchema>;

/** Ends a tenancy without a successor (flat empty, or the tenant leaves Mieterstrom). Ends the running contract too. */
export const belegungBeendenSchema = z.object({ bis: isoDate });
export type BelegungBeenden = z.infer<typeof belegungBeendenSchema>;

/**
 * Tenant change: the old Belegung and its running contract end on `bis`, a new Belegung starts with `neu.von` and gets a
 * new contract with the standard conditions copied. History stays visible.
 */
export const mieterwechselSchema = z
  .object({ bis: isoDate, neu: belegungInputSchema })
  .refine((v) => v.neu.von > v.bis, { path: ["neu", "von"], message: "Einzug muss nach dem Auszug liegen" });
export type Mieterwechsel = z.infer<typeof mieterwechselSchema>;

/* ---------- Stromvertrag ---------- */

export const STROMVERTRAG_STATUS = ["nicht_erstellt", "wartet_auf_unterschrift", "unterschrieben"] as const;
export type StromvertragStatus = (typeof STROMVERTRAG_STATUS)[number];
export const STROMVERTRAG_STATUS_LABEL: Record<StromvertragStatus, string> = {
  nicht_erstellt: "Vertrag noch nicht erstellt",
  wartet_auf_unterschrift: "Wartet auf Unterschrift",
  unterschrieben: "Unterschrieben",
};

/**
 * The contract of one Zähler. `belegungId` null means the owner (Vermieter) is the counterparty (Allgemeinstrom,
 * Wärmepumpe). Prices are copies of the standard conditions taken at creation; `preiseAbweichend` unlocks them.
 */
export interface Stromvertrag {
  id: string;
  zaehlerId: string;
  belegungId: string | null;
  status: StromvertragStatus;
  von: string | null;
  bis: string | null;
  /** EUR per kWh. */
  pvArbeitspreis: number | null;
  /** EUR per kWh. */
  reststrompreis: number | null;
  /** EUR per month. */
  grundgebuehr: number | null;
  verbrauchGeschaetztKwh: number | null;
  /** EUR per month. */
  monatlicherAbschlag: number | null;
  abschlagManuell: boolean;
  preiseAbweichend: boolean;
}

/** What a save of the contract details must satisfy. Empty dates are "not known yet". */
export const stromvertragInputSchema = z.object({
  status: z.enum(STROMVERTRAG_STATUS),
  von: dateOrEmpty,
  bis: dateOrEmpty,
  pvArbeitspreis: eurPerKwh("PV-Arbeitspreis"),
  reststrompreis: eurPerKwh("Reststrompreis"),
  grundgebuehr: euroBetrag("Grundgebühr"),
  /** Null until the landlord knows it; the Abschlag can only be calculated once it is set. */
  verbrauchGeschaetztKwh: num("Geschätzter Verbrauch").int("Ganze kWh angeben").max(1_000_000, "Wert ist zu groß").nullable(),
  monatlicherAbschlag: euroBetrag("Abschlag").nullable(),
  abschlagManuell: z.boolean(),
  preiseAbweichend: z.boolean(),
});
export type StromvertragInput = z.infer<typeof stromvertragInputSchema>;

/** Creating a contract: prices left out are copied from the standard conditions, the Abschlag is calculated. */
export const stromvertragAnlegenSchema = stromvertragInputSchema.partial().extend({
  zaehlerId: z.string().min(1),
  belegungId: z.string().min(1).nullable(),
});
export type StromvertragAnlegen = z.infer<typeof stromvertragAnlegenSchema>;

/* ---------- Standard conditions ---------- */

/**
 * The Projekt's standard conditions ("Empfehlung von Dach für Dach"), set by D4D from the Wirtschaftlichkeitsrechnung.
 * The landlord may accept or change the three prices; `pvAnteilPrognose` is set by D4D only. Stored values may be unset.
 */
export interface StandardKonditionen {
  /** EUR per kWh. */
  pvArbeitspreis: number | null;
  /** EUR per kWh. */
  reststrompreis: number | null;
  /** EUR per month. */
  grundgebuehr: number | null;
  /** Share of consumption covered by PV, 0 to 1. */
  pvAnteilPrognose: number | null;
}

export const standardKonditionenSchema = z.object({
  pvArbeitspreis: eurPerKwh("PV-Arbeitspreis"),
  reststrompreis: eurPerKwh("Reststrompreis"),
  grundgebuehr: euroBetrag("Grundgebühr"),
});
export type StandardKonditionenInput = z.infer<typeof standardKonditionenSchema>;

export const standardKonditionenAdminSchema = standardKonditionenSchema.extend({
  pvAnteilPrognose: num("PV-Anteil").max(1, "Anteil zwischen 0 und 1 angeben"),
});
export type StandardKonditionenAdminInput = z.infer<typeof standardKonditionenAdminSchema>;

/* ---------- Abschlag ---------- */

export interface AbschlagEingaben {
  /** Estimated consumption per year. */
  verbrauchKwh: number;
  /** EUR per kWh. */
  pvArbeitspreis: number;
  /** EUR per kWh. */
  reststrompreis: number;
  /** EUR per month. */
  grundgebuehr: number;
  /** 0 to 1. */
  pvAnteil: number;
}

/**
 * Monthly Abschlag in whole euros (decided 2026-12-03):
 * ceil(Grundgebühr + kWh per year * (pvAnteil * PV price + (1 - pvAnteil) * Reststrom price) / 12).
 * Rounded to cents before ceil, so float noise (60.0000000001) does not add a euro.
 */
export function berechneAbschlag({ verbrauchKwh, pvArbeitspreis, reststrompreis, grundgebuehr, pvAnteil }: AbschlagEingaben): number {
  const values = [verbrauchKwh, pvArbeitspreis, reststrompreis, grundgebuehr, pvAnteil];
  if (values.some((v) => !Number.isFinite(v) || v < 0) || pvAnteil > 1) {
    throw new RangeError("berechneAbschlag: inputs must be finite, not negative, and pvAnteil at most 1");
  }
  const mischpreis = pvAnteil * pvArbeitspreis + (1 - pvAnteil) * reststrompreis;
  const monatlich = grundgebuehr + (verbrauchKwh * mischpreis) / 12;
  return Math.ceil(Math.round(monatlich * 100) / 100);
}

export interface AbschlagSpanne {
  /** Running contracts that have an Abschlag. */
  anzahl: number;
  /** EUR per month over those contracts. */
  summe: number;
  min: number | null;
  max: number | null;
}

/** Project level shows at most the sum or the range of the contracts' Abschläge, never one Abschlag of its own. */
export function abschlagSpanne(vertraege: Pick<Stromvertrag, "bis" | "monatlicherAbschlag">[]): AbschlagSpanne {
  const betraege = vertraege.filter((v) => v.bis === null && v.monatlicherAbschlag !== null).map((v) => v.monatlicherAbschlag as number);
  return {
    anzahl: betraege.length,
    summe: Math.round(betraege.reduce((a, b) => a + b, 0) * 100) / 100,
    min: betraege.length ? Math.min(...betraege) : null,
    max: betraege.length ? Math.max(...betraege) : null,
  };
}

/* ---------- Installation (onboarding step 4) ---------- */

/** The landlord ticks these with their Fachbetrieb. Keys are stored, so never rename one. */
export const INSTALLATION_TODOS = [
  { key: "anmeldung_pv_messkonzept", label: "Anmeldung PV-Anlage & Messkonzept", zustaendig: "Fachbetrieb" },
  { key: "installation_pv", label: "Installation PV-Anlage", zustaendig: "Fachbetrieb" },
  { key: "fertigmeldung_pv", label: "Fertigmeldung der PV-Anlage", zustaendig: "Fachbetrieb" },
  { key: "hauptzaehler_z1", label: "Hauptzähler Z1 gesetzt", zustaendig: "Fachbetrieb / VNB" },
  { key: "hardware_installiert", label: "Hardware von Dach für Dach installiert", zustaendig: "Fachbetrieb" },
  { key: "dokumentation", label: "Dokumentation der Installation an Dach für Dach", zustaendig: "Fachbetrieb / Vermieter" },
] as const;
export type InstallationTodoKey = (typeof INSTALLATION_TODOS)[number]["key"];
const INSTALLATION_TODO_KEYS = INSTALLATION_TODOS.map((t) => t.key) as [InstallationTodoKey, ...InstallationTodoKey[]];

/** "Ablauf der Installation", maintained by D4D. Same order as the database enum. */
export const INSTALLATION_STATUS = ["hardware_verschickt", "installation_vor_ort", "pruefung", "abgeschlossen"] as const;
export type InstallationStatus = (typeof INSTALLATION_STATUS)[number];
export const INSTALLATION_STATUS_LABEL: Record<InstallationStatus, string> = {
  hardware_verschickt: "Hardware an Installateur geschickt",
  installation_vor_ort: "Installation vor Ort",
  pruefung: "Prüfung: Daten kommen an",
  abgeschlossen: "Installation abgeschlossen",
};

export interface Installation {
  termin: string | null;
  todos: InstallationTodoKey[];
  /** Set by "D4D benachrichtigen". */
  gemeldetAt: string | null;
  status: InstallationStatus | null;
  /** Tracking number of the hardware parcel, set by D4D. */
  sendungsnummer: string | null;
}

export const installationKundeSchema = z.object({
  termin: dateOrEmpty,
  todos: z.array(z.enum(INSTALLATION_TODO_KEYS)).refine((t) => new Set(t).size === t.length, "Jeden Punkt nur einmal angeben"),
});
export type InstallationKundeInput = z.infer<typeof installationKundeSchema>;

export const sendungsnummerSchema = z.string().trim().max(100, "Höchstens 100 Zeichen");

/* ---------- Netz, Messung und Reststrom (admin only) ---------- */

export const MESSSTELLENBETREIBER_ARTEN = ["gmsb", "wmsb"] as const;
export type MessstellenbetreiberArt = (typeof MESSSTELLENBETREIBER_ARTEN)[number];
export const MESSSTELLENBETREIBER_LABEL: Record<MessstellenbetreiberArt, string> = {
  gmsb: "Grundzuständig (gMSB)",
  wmsb: "Wettbewerblich (wMSB)",
};

/** The Projekt fields the readiness checks "Netzbetreiber, …", "Reststromanbieter und Tarif" and "Unterschriebener Auftrag" read. */
export interface Netzdaten {
  netzbetreiber: string | null;
  messstellenbetreiber: MessstellenbetreiberArt | null;
  startdatum: string | null;
  reststromAnbieter: string | null;
  reststromTarif: string | null;
  unterschriftAuftrag: boolean;
}

const kurztext = z
  .string()
  .trim()
  .max(200, "Höchstens 200 Zeichen")
  .nullable()
  .transform((v) => (v === "" ? null : v));

export const netzdatenSchema = z.object({
  netzbetreiber: kurztext,
  messstellenbetreiber: z.enum(MESSSTELLENBETREIBER_ARTEN).nullable(),
  startdatum: isoDate.nullable(),
  reststromAnbieter: kurztext,
  reststromTarif: kurztext,
  unterschriftAuftrag: z.boolean(),
});

/* ---------- Onboarding steps ---------- */

export const ONBOARDING_STEPS = [
  { key: "basisdaten", label: "Basisdaten eingeben" },
  { key: "zaehler", label: "Zähler erfassen" },
  { key: "vertraege", label: "Mieterstromverträge aufsetzen" },
  { key: "installation", label: "Installation durchführen" },
  { key: "portal", label: "Kundenportal & Abrechnung" },
] as const;
export type OnboardingStepKey = (typeof ONBOARDING_STEPS)[number]["key"];
export type OnboardingStepState = "offen" | "erledigt";

/** The data the five step states are derived from. Kept separate from Projekt so any view can build it. */
export interface OnboardingStand {
  basisdaten: Basisdaten;
  steuer: Pick<Steuer, "umsatzsteuerpflichtig" | "ustId">;
  zaehler: Pick<ZaehlerDaten, "id" | "mieterstrom">[];
  vertraege: Pick<Stromvertrag, "zaehlerId" | "status" | "bis">[];
  installationStatus: InstallationStatus | null;
  portalFreigeschaltet: boolean;
}

/**
 * Derived, never stored. A step is "erledigt" when:
 * basisdaten: Basisdaten and Steuerliche Angaben pass their schemas;
 * zaehler: at least one Mieterstrom meter exists;
 * vertraege: every Mieterstrom meter has a running contract (no end date) that is signed;
 * installation: D4D set the installation status to "abgeschlossen";
 * portal: the portal is unlocked for the Projekt.
 */
export function stepState(stand: OnboardingStand): Record<OnboardingStepKey, OnboardingStepState> {
  const state = (done: boolean): OnboardingStepState => (done ? "erledigt" : "offen");
  const mieterstromZaehler = stand.zaehler.filter((z) => z.mieterstrom);
  const signed = new Set(stand.vertraege.filter((v) => v.bis === null && v.status === "unterschrieben").map((v) => v.zaehlerId));
  return {
    basisdaten: state(
      basisdatenSchema.safeParse(stand.basisdaten).success &&
        stand.steuer.umsatzsteuerpflichtig !== null &&
        steuerSchema.safeParse({ ...stand.steuer, reststromtarif: null }).success,
    ),
    zaehler: state(mieterstromZaehler.length > 0),
    vertraege: state(mieterstromZaehler.length > 0 && mieterstromZaehler.every((z) => signed.has(z.id))),
    installation: state(stand.installationStatus === "abgeschlossen"),
    portal: state(stand.portalFreigeschaltet),
  };
}

/* ------------------------------------------------------------------ */
/* Admin-only records                                                  */
/* ------------------------------------------------------------------ */

export const ROLE_LABEL: Record<Role, string> = {
  kunde: "Vermieter",
  admin: "Dach für Dach",
};

/** Mirrors the audit_entitaet and audit_aktion enums of the API. */
export const AUDIT_ENTITAETEN = ["kunde", "projekt", "wohnung", "zaehler", "stromvertrag", "anmeldung", "belegung", "zaehlerstand", "abrechnung"] as const;
export type AuditEntitaet = (typeof AUDIT_ENTITAETEN)[number];
export const AUDIT_AKTIONEN = ["anlegen", "aendern", "loeschen", "anmelden"] as const;
export type AuditAktion = (typeof AUDIT_AKTIONEN)[number];

const AUDIT_ENTITAET_LABEL: Record<AuditEntitaet, string> = {
  kunde: "Vermieter",
  projekt: "Projekt",
  wohnung: "Wohnung",
  zaehler: "Zähler",
  stromvertrag: "Stromvertrag",
  anmeldung: "Anmeldung",
  belegung: "Mieter",
  zaehlerstand: "Zählerstand",
  abrechnung: "Abrechnung",
};

const AUDIT_AKTION_LABEL: Record<AuditAktion, string> = {
  anlegen: "angelegt",
  aendern: "geändert",
  loeschen: "gelöscht",
  anmelden: "",
};

/** One audit entry. Only the names of changed fields are stored, never their values. */
export interface AuditEntry {
  id: string;
  /** Null for entries that belong to a person, not a building: Vermieter changes and sign-ins. */
  projektId: string | null;
  at: string;
  actorEmail: string;
  actorRole: Role;
  entitaet: AuditEntitaet;
  aktion: AuditAktion;
  changes: string[];
  /** "claude" for changes made through the Claude connection (MCP). Absent in mock entries, which are all web. */
  source?: "web" | "claude";
}

/** "Zähler geändert", "Wohnung angelegt", "Anmeldung". */
export function auditLabel(e: Pick<AuditEntry, "entitaet" | "aktion">): string {
  return [AUDIT_ENTITAET_LABEL[e.entitaet], AUDIT_AKTION_LABEL[e.aktion]].filter(Boolean).join(" ");
}

export interface AuditPage {
  items: AuditEntry[];
  nextCursor: string | null;
}

/** The newest audit entry of a Projekt, shown in the admin list. */
export interface LastChange {
  at: string;
  actorEmail: string;
  actorRole: Role;
}

export interface OutboxMail {
  id: string;
  at: string;
  to: string;
  subject: string;
  /** Empty for mails that belong to no projekt, such as a password reset. */
  projektId: string;
  /** Mock only: the link the simulated mail carries, so the flow can be clicked through locally. */
  link?: string;
}

/** Whether the landlord of a projekt can already sign in. */
export type KontoStatus = "aktiv" | "eingeladen" | "keine_einladung";

export const KONTO_STATUS_LABEL: Record<KontoStatus, string> = {
  aktiv: "Konto aktiv",
  eingeladen: "Eingeladen",
  keine_einladung: "Nicht eingeladen",
};

export interface ProjektListItem {
  id: string;
  objekt: string;
  vermieterName: string;
  vermieterEmail: string;
  vertragsstatus: Vertragsstatus | null;
  progress: ProjektProgress;
  /** The five onboarding steps, derived with stepState from the same rows as the detail page. */
  onboarding: Record<OnboardingStepKey, OnboardingStepState>;
  konto: KontoStatus;
  mieterCount: number;
  bereitschaft: BereitschaftSummary;
  updatedAt: string;
  zuletztGeaendert: LastChange | null;
}

/* ------------------------------------------------------------------ */
/* Admin: register a Projekt                                           */
/* ------------------------------------------------------------------ */

/** A landlord to pick when registering a Projekt. Imported Kunden may lack an email. */
export interface KundeOption {
  id: string;
  name: string;
  email: string | null;
}

/** Only what a login needs. The rest is filled in later on the Projekt page. */
export const neuerKundeSchema = z.object({
  vorname: required("Vorname angeben"),
  nachname: required("Nachname angeben"),
  email: z.string().trim().email("Gültige E-Mail-Adresse angeben"),
  firma: z.string().trim().max(200),
  telefon: z.string().trim().max(50),
});
export type NeuerKunde = z.infer<typeof neuerKundeSchema>;

/** A new building starts before the portal step: Kundenportal and Jahresabrechnung unlock pages that need meters and contracts first. */
export const VERTRAGSSTATUS_BEI_ANLAGE = ["beauftragung", "kickoff", "mieterstromvertraege", "installation"] as const satisfies readonly Vertragsstatus[];

const adressTeil = (v: string | null | undefined) =>
  (v ?? "")
    .toLowerCase()
    .replace(/stra(ß|ss)e|str\./g, "str")
    .replace(/[\s.-]/g, "");

/** Compares the buildings of one landlord: case, spaces and "Straße" / "Str." spelling ignored. Null without a street. */
export function adressSchluessel(strasse: string | null | undefined, hausnummer: string | null | undefined): string | null {
  const s = adressTeil(strasse);
  return s ? `${s}|${adressTeil(hausnummer)}` : null;
}

/** Deliberately loose (2026-11-25): every field but a name for the building is optional until the data entry is settled. */
export const neuesProjektSchema = z
  .object({
    projektname: z.string().trim().max(200),
    strasse: z.string().trim().max(200),
    hausnummer: z.string().trim().max(20),
    plz: z.string().trim().refine((v) => v === "" || /^\d{5}$/.test(v), "Fünfstellige PLZ angeben"),
    ort: z.string().trim().max(200),
    vertragsstatus: z.enum(VERTRAGSSTATUS_BEI_ANLAGE),
  })
  .refine((p) => p.projektname !== "" || p.strasse !== "", { path: ["projektname"], message: "Projektname oder Straße angeben" });
export type NeuesProjekt = z.infer<typeof neuesProjektSchema>;

/* ------------------------------------------------------------------ */
/* Invitations                                                         */
/* ------------------------------------------------------------------ */

export const invitationInputSchema = z.object({
  projektId: z.string().min(1, "Projekt wählen"),
  email: z.string().trim().email("Gültige E-Mail-Adresse angeben"),
});
export type InvitationInput = z.infer<typeof invitationInputSchema>;

export interface Invitation {
  id: string;
  projektId: string;
  objekt: string;
  email: string;
  /** Secret part of the registration link. Only admins ever receive it. */
  token: string;
  createdAt: string;
  acceptedAt: string | null;
}

/** What the registration page may learn from a token before anyone is signed in. */
export interface InvitationPreview {
  email: string;
  name: string;
  objekt: string;
}

export const MIN_PASSWORD_LENGTH = 10;

const newPassword = z.string().min(MIN_PASSWORD_LENGTH, `Mindestens ${MIN_PASSWORD_LENGTH} Zeichen`);

export const registrationSchema = z.object({ password: newPassword });

/** A new password typed twice, on /login and /konto. */
export const passwordChoiceSchema = z
  .object({ password: newPassword, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Die Passwörter stimmen nicht überein." });
export type PasswordChoice = z.infer<typeof passwordChoiceSchema>;

/** What the login page does after the email: password field, first-login code, or no access. */
export const ANMELDE_STATUS = ["passwort", "erstanmeldung", "unbekannt"] as const;
export type AnmeldeStatus = (typeof ANMELDE_STATUS)[number];

/* ------------------------------------------------------------------ */
/* Termine (meeting booking)                                           */
/* ------------------------------------------------------------------ */

export const TERMIN_THEMEN = [
  "Kickoff & Konditionen",
  "Mieter & Zähler",
  "Preise & Abschläge",
  "Installation",
  "Sonstiges",
] as const;
export type TerminThema = (typeof TERMIN_THEMEN)[number];

export interface TeamMember {
  id: string;
  name: string;
  rolle: string;
}

export interface Termin {
  id: string;
  userId: string;
  projektId: string;
  thema: TerminThema;
  personId: string;
  personName: string;
  /** ISO timestamp, local wall-clock time of the booking day */
  startsAt: string;
  dauerMin: number;
  email: string;
  nachricht: string;
  status: "bestaetigt" | "storniert";
  createdAt: string;
}

export const terminInputSchema = z.object({
  thema: z.enum(TERMIN_THEMEN),
  personId: z.string().min(1),
  startsAt: z.string().min(1),
  email: z.string().trim().email("Gültige E-Mail-Adresse angeben"),
  nachricht: z.string().max(1000, "Maximal 1000 Zeichen"),
});
export type TerminInput = z.infer<typeof terminInputSchema>;

export interface DayAvailability {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  times: string[];
}

/* ------------------------------------------------------------------ */
/* Chat (RAG)                                                          */
/* ------------------------------------------------------------------ */

export interface ChatSource {
  id: string;
  title: string;
  excerpt: string;
  href?: string;
}

export interface ChatTrace {
  retrieved: { id: string; title: string; score: number }[];
  ms: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  at: string;
  sources?: ChatSource[];
  trace?: ChatTrace;
  /** The assistant could not answer reliably: offer a human. */
  handoff?: boolean;
  feedback?: "up" | "down" | null;
}

export type ChatEvent =
  | { type: "status"; text: string }
  | { type: "retrieved"; chunks: ChatTrace["retrieved"] }
  | { type: "delta"; text: string };

export * from "./abrechnung";
