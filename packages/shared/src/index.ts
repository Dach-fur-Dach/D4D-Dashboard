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
  abschlag: num("Abschlag"),
  startdatum: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Startdatum angeben"),
});
/** Stored values may be unfilled (null / ""); the schema above is what a save must satisfy. */
export interface Preise {
  arbeitspreisPv: number | null;
  arbeitspreisReststrom: number | null;
  grundgebuehr: number | null;
  abschlag: number | null;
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
    umsatzsteuerpflichtig: z.boolean(),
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
  preise: "Preise & Abschläge",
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
/* Admin-only records                                                  */
/* ------------------------------------------------------------------ */

export const ROLE_LABEL: Record<Role, string> = {
  kunde: "Vermieter",
  admin: "Dach für Dach",
};

/** Mirrors the audit_entitaet and audit_aktion enums of the API. */
export const AUDIT_ENTITAETEN = ["kunde", "projekt", "wohnung", "zaehler", "stromvertrag", "anmeldung"] as const;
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

/** Deliberately loose (2026-11-25): every field but a name for the building is optional until the data entry is settled. */
export const neuesProjektSchema = z
  .object({
    projektname: z.string().trim().max(200),
    strasse: z.string().trim().max(200),
    hausnummer: z.string().trim().max(20),
    plz: z.string().trim().refine((v) => v === "" || /^\d{5}$/.test(v), "Fünfstellige PLZ angeben"),
    ort: z.string().trim().max(200),
    vertragsstatus: z.enum(VERTRAGSSTATUS),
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

/** A new password typed twice, on /passwort-setzen and /konto. */
export const passwordChoiceSchema = z
  .object({ password: newPassword, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Die Passwörter stimmen nicht überein." });
export type PasswordChoice = z.infer<typeof passwordChoiceSchema>;

/** The two Supabase email links that lead to /passwort-setzen. */
export const PASSWORD_LINK_TYPES = ["invite", "recovery"] as const;
export type PasswordLinkType = (typeof PASSWORD_LINK_TYPES)[number];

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
