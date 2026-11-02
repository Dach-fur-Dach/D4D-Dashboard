import type { AuditEntry, ChatMessage, OutboxMail, Projekt, Role, TeamMember, Termin } from "@d4d/shared";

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

export interface MockDb {
  users: MockUser[];
  projekte: Projekt[];
  audit: AuditEntry[];
  outbox: OutboxMail[];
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
      mieter: [],
      weitereZaehler: [],
      preise: { arbeitspreisPv: null, arbeitspreisReststrom: null, grundgebuehr: null, abschlag: null, startdatum: "" },
      steuer: { umsatzsteuerpflichtig: true, ustId: "", reststromtarif: null },
      bemerkung: { kundeNotiz: "", interneNotiz: "" },
      updatedAt: NOW(),
    },
  ];

  return { users, projekte, audit: [], outbox: [], termine: [], chat: {} };
}
