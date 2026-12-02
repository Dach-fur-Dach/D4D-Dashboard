import type { AuditEntry, ChatMessage, Invitation, NeuerKunde, OutboxMail, Projekt, Role, TeamMember, Termin } from "@d4d/shared";

/**
 * DEMO DATA ONLY. Fictional people on reserved .test / example domains.
 * Delete apps/web/src/lib/mock when the real API is wired in.
 * Vertragsstatus varies on purpose so every stepper state can be seen; in the real flow
 * a landlord only gets portal access once the status reaches "kundenportal".
 */
export interface MockUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  password: string;
  mfaEnabled: boolean;
}

export interface PasswordReset {
  token: string;
  userId: string;
  createdAt: string;
}

/** A landlord registered by an admin before any Projekt of theirs exists. The id doubles as the Projekt's ownerUserId. */
export type MockKunde = NeuerKunde & { id: string };

/** The API keeps a projektname next to the address; the UI's Projekt has none, so the mock stores it only for the list label. */
export type MockProjekt = Projekt & { projektname?: string };

export interface MockDb {
  users: MockUser[];
  kunden: MockKunde[];
  projekte: MockProjekt[];
  audit: AuditEntry[];
  outbox: OutboxMail[];
  invitations: Invitation[];
  /** Open password reset links. Simulated: the mail lands in the outbox. */
  resets: PasswordReset[];
  termine: Termin[];
  chat: Record<string, ChatMessage[]>;
}

/** Fictional demo team. The real list comes from the backend. */
export const DEMO_TEAM: TeamMember[] = [
  { id: "t-1", name: "Lena Beispiel", rolle: "Projektbetreuung" },
  { id: "t-2", name: "Tim Muster", rolle: "Zähler & Messkonzept" },
  { id: "t-3", name: "Sara Demo", rolle: "Preise & Abrechnung" },
];

const DEMO_PASSWORD = "demo1234";

/** The mock "Google account": signing in with Google resolves to this existing user. */
export const DEMO_GOOGLE_EMAIL = "bernd.beispiel@example.test";

/** Open invitation in the seed, so the registration page can be tried without an admin first. */
export const DEMO_INVITE_TOKEN = "demo-einladung-cora";

export const DEMO_ACCOUNTS = [
  { label: "Vermieterin (Projekt in Vertragsphase)", email: "anna.muster@example.test", password: DEMO_PASSWORD },
  { label: "Vermieter (Kundenportal freigeschaltet)", email: "bernd.beispiel@example.test", password: DEMO_PASSWORD },
  { label: "D4D Admin", email: "admin@d4d.test", password: DEMO_PASSWORD },
] as const;

const NOW = () => new Date().toISOString();

export function createSeed(): MockDb {
  const users: MockUser[] = [
    { id: "u-anna", email: "anna.muster@example.test", name: "Anna Muster", role: "kunde", password: DEMO_PASSWORD, mfaEnabled: false },
    { id: "u-bernd", email: "bernd.beispiel@example.test", name: "Bernd Beispiel", role: "kunde", password: DEMO_PASSWORD, mfaEnabled: false },
    { id: "u-admin", email: "admin@d4d.test", name: "D4D Admin", role: "admin", password: DEMO_PASSWORD, mfaEnabled: false },
  ];

  const projekte: Projekt[] = [
    {
      id: "p-1",
      ownerUserId: "u-anna",
      vertragsstatus: "mieterstromvertraege",
      basisdaten: {
        objektadresse: { strasse: "Musterstraße", hausnummer: "12", plz: "80331", ort: "München" },
        kontakt: { vorname: "Anna", nachname: "Muster", email: "anna.muster@example.test", telefon: "+49 89 000000" },
        rechnungsadresse: { strasse: "Musterstraße", hausnummer: "12", plz: "80331", ort: "München" },
      },
      mieter: [
        {
          id: "m-1",
          vorname: "Clara",
          name: "Hoffmann",
          wohnung: "EG links",
          rechnungsadresse: "",
          zaehler: { zaehlertyp: "Unterzähler", nummerAlt: "1EMH0012345", nummerNeu: "", einbaudatum: "" },
        },
        {
          id: "m-2",
          vorname: "David",
          name: "Krämer",
          wohnung: "1. OG rechts",
          rechnungsadresse: "",
          zaehler: { zaehlertyp: "Unterzähler", nummerAlt: "1EMH0012346", nummerNeu: "", einbaudatum: "" },
        },
        {
          id: "m-3",
          vorname: "Elif",
          name: "Yildiz",
          wohnung: "2. OG links",
          rechnungsadresse: "",
          zaehler: { zaehlertyp: "", nummerAlt: "", nummerNeu: "", einbaudatum: "" },
        },
      ],
      weitereZaehler: [
        { id: "z-1", art: "Allgemeinstrom", nummer: "1EMH0099001", einbaudatum: "" },
        { id: "z-2", art: "PV-Erzeugung", nummer: "", einbaudatum: "" },
      ],
      preise: {
        arbeitspreisPv: 27,
        arbeitspreisReststrom: 31,
        grundgebuehr: 10,
        abschlag: null,
        startdatum: "2027-01-01",
      },
      steuer: { umsatzsteuerpflichtig: false, ustId: "", reststromtarif: null },
      bemerkung: {
        kundeNotiz: "",
        interneNotiz: "Demo: Mieter 3 hat noch keinen Zähler zugeordnet. Rückruf nach Kickoff offen.",
      },
      updatedAt: NOW(),
    },
    {
      id: "p-2",
      ownerUserId: "u-bernd",
      vertragsstatus: "kundenportal",
      basisdaten: {
        objektadresse: { strasse: "Beispielweg", hausnummer: "4", plz: "50667", ort: "Köln" },
        kontakt: { vorname: "Bernd", nachname: "Beispiel", email: "bernd.beispiel@example.test", telefon: "" },
        rechnungsadresse: { strasse: "", hausnummer: "", plz: "", ort: "" },
      },
      mieter: [
        {
          id: "m-6",
          vorname: "Greta",
          name: "Schulz",
          wohnung: "EG links",
          rechnungsadresse: "Beispielweg 4, 50667 Köln",
          zaehler: { zaehlertyp: "Unterzähler", nummerAlt: "1EMH0055001", nummerNeu: "1EMH0066001", einbaudatum: "2026-10-12" },
        },
        {
          id: "m-7",
          vorname: "Hakan",
          name: "Aydin",
          wohnung: "1. OG links",
          rechnungsadresse: "Beispielweg 4, 50667 Köln",
          zaehler: { zaehlertyp: "Unterzähler", nummerAlt: "1EMH0055002", nummerNeu: "1EMH0066002", einbaudatum: "2026-10-12" },
        },
        {
          id: "m-8",
          vorname: "Ines",
          name: "Roth",
          wohnung: "2. OG rechts",
          rechnungsadresse: "Beispielweg 4, 50667 Köln",
          zaehler: { zaehlertyp: "Unterzähler", nummerAlt: "1EMH0055003", nummerNeu: "", einbaudatum: "" },
        },
      ],
      weitereZaehler: [
        { id: "z-3", art: "Allgemeinstrom", nummer: "1EMH0099100", einbaudatum: "2026-10-12" },
        { id: "z-4", art: "PV-Erzeugung", nummer: "1EMH0099101", einbaudatum: "2026-10-14" },
        { id: "z-5", art: "Summenzähler", nummer: "1EMH0099102", einbaudatum: "2026-10-14" },
      ],
      preise: { arbeitspreisPv: 27, arbeitspreisReststrom: 31, grundgebuehr: 10, abschlag: 62, startdatum: "2026-12-01" },
      steuer: {
        umsatzsteuerpflichtig: true,
        ustId: "DE123456789",
        reststromtarif: { name: "reststromtarif-beispiel.pdf", size: 120000, uploadedAt: new Date().toISOString() },
      },
      bemerkung: { kundeNotiz: "", interneNotiz: "" },
      updatedAt: NOW(),
    },
    {
      id: "p-3",
      ownerUserId: "u-cora",
      vertragsstatus: "installation",
      basisdaten: {
        objektadresse: { strasse: "Gartenallee", hausnummer: "7", plz: "20095", ort: "Hamburg" },
        kontakt: { vorname: "Cora", nachname: "Neu", email: "cora.neu@example.test", telefon: "+49 40 000000" },
        rechnungsadresse: { strasse: "Gartenallee", hausnummer: "7", plz: "20095", ort: "Hamburg" },
      },
      mieter: [],
      weitereZaehler: [],
      preise: { arbeitspreisPv: 26, arbeitspreisReststrom: 30, grundgebuehr: 10, abschlag: 55, startdatum: "2027-03-01" },
      steuer: { umsatzsteuerpflichtig: false, ustId: "", reststromtarif: null },
      bemerkung: { kundeNotiz: "", interneNotiz: "" },
      updatedAt: NOW(),
    },
    {
      id: "p-4",
      ownerUserId: "u-bernd",
      vertragsstatus: "kickoff",
      basisdaten: {
        objektadresse: { strasse: "Rheinstraße", hausnummer: "21", plz: "50668", ort: "Köln" },
        kontakt: { vorname: "Bernd", nachname: "Beispiel", email: "bernd.beispiel@example.test", telefon: "+49 221 000000" },
        rechnungsadresse: { strasse: "Beispielweg", hausnummer: "4", plz: "50667", ort: "Köln" },
      },
      mieter: [
        {
          id: "m-4",
          vorname: "Fatma",
          name: "Demir",
          wohnung: "EG",
          rechnungsadresse: "",
          zaehler: { zaehlertyp: "Unterzähler", nummerAlt: "1EMH0077001", nummerNeu: "", einbaudatum: "" },
        },
        {
          id: "m-5",
          vorname: "Jonas",
          name: "Weber",
          wohnung: "1. OG",
          rechnungsadresse: "",
          zaehler: { zaehlertyp: "Unterzähler", nummerAlt: "1EMH0077002", nummerNeu: "", einbaudatum: "" },
        },
      ],
      weitereZaehler: [],
      preise: { arbeitspreisPv: null, arbeitspreisReststrom: null, grundgebuehr: null, abschlag: null, startdatum: "" },
      steuer: { umsatzsteuerpflichtig: false, ustId: "", reststromtarif: null },
      bemerkung: { kundeNotiz: "", interneNotiz: "Demo: zweites Objekt desselben Vermieters." },
      updatedAt: NOW(),
    },
  ];

  const invitations: Invitation[] = [
    {
      id: "inv-1",
      projektId: "p-3",
      objekt: "Gartenallee 7, 20095 Hamburg",
      email: "cora.neu@example.test",
      token: DEMO_INVITE_TOKEN,
      createdAt: NOW(),
      acceptedAt: null,
    },
  ];

  return { users, kunden: [], projekte, audit: [], outbox: [], invitations, resets: [], termine: [], chat: {} };
}
