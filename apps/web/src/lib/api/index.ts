import type {
  AbrechnungDetail,
  AbrechnungslaufInput,
  Abrechnungsbereitschaft,
  AbrechnungUebersichtZeile,
  AbrechnungZaehlerInput,
  AnmeldeStatus,
  AuditEntry,
  AuditPage,
  Belegung,
  BelegungBeenden,
  BelegungInput,
  ChatEvent,
  ChatMessage,
  DayAvailability,
  Installation,
  InstallationKundeInput,
  InstallationStatus,
  Netzdaten,
  Invitation,
  InvitationInput,
  InvitationPreview,
  TeamMember,
  Termin,
  TerminInput,
  KundeOption,
  KundeProjekt,
  Mieterwechsel,
  NeuerKunde,
  NeuesProjekt,
  OutboxMail,
  Projekt,
  ProjektListItem,
  ProjektSummary,
  Role,
  SectionKey,
  SessionUser,
  StandardKonditionen,
  StandardKonditionenAdminInput,
  StandardKonditionenInput,
  Stromvertrag,
  StromvertragAnlegen,
  StromvertragInput,
  Vertragsstatus,
  ZaehlerAdminInput,
  ZaehlerDaten,
  ZaehlerKundeInput,
  WohnungDaten,
  WohnungInput,
  Zaehlerstand,
  ZaehlerstandImport,
  ZaehlerstandImportErgebnis,
  ZaehlerstandInput,
} from "@d4d/shared";
/** Who a new building belongs to: a landlord from the list, or one created together with it. */
export type NeuerVermieter = { kundeId: string } | { neu: NeuerKunde };

import { mockApi } from "@/lib/mock/api";
import { httpApi } from "./http";

export type LoginResult =
  | { status: "ok"; user: SessionUser }
  | { status: "totp_required" }
  | { status: "totp_enrollment_required" };

/**
 * The contract the UI depends on. `mockApi` implements it against localStorage.
 * `httpApi` implements it against the Express API (apps/api) when NEXT_PUBLIC_API_MODE=http; pages never change.
 */
export interface Api {
  session: {
    login(email: string, password: string): Promise<LoginResult>;
    /** Starts the Google OAuth flow. Access stays invite-only: unknown Google accounts are rejected. */
    loginWithGoogle(): Promise<LoginResult>;
    verifyTotp(code: string): Promise<SessionUser>;
    /** `qrCode` is an image data URL; only real Supabase enrollments have one. */
    enrollTotp(): Promise<{ secret: string; qrCode?: string }>;
    confirmTotp(code: string): Promise<SessionUser>;
    logout(): Promise<void>;
    /** Public: lets the registration page greet the invited landlord. */
    invitation(token: string): Promise<InvitationPreview>;
    register(token: string, password: string): Promise<SessionUser>;
    registerWithGoogle(token: string): Promise<SessionUser>;
    /** Login step one. Reveals whether the email belongs to a customer (accepted, rate limited by the API). */
    checkEmail(email: string): Promise<AnmeldeStatus>;
    /** Emails a six-digit code for the first login or a forgotten password. `demoCode` only in mock mode. */
    sendLoginCode(email: string): Promise<{ demoCode?: string }>;
    /** Checks the code and opens a limited session that may only set a password. */
    verifyLoginCode(email: string, code: string): Promise<void>;
    /** Sets the password after `verifyLoginCode` and starts the session like a normal sign-in. */
    setPassword(password: string): Promise<LoginResult>;
    changePassword(currentPassword: string, newPassword: string): Promise<void>;
  };
  projekte: {
    /** The signed-in landlord's projects, one per building. */
    listMine(): Promise<ProjektSummary[]>;
    /** One of the landlord's own projects; the first one when no id is given. */
    mine(id?: string): Promise<KundeProjekt>;
    list(): Promise<ProjektListItem[]>;
    get(id: string): Promise<Projekt | KundeProjekt>;
    saveSection(id: string, key: SectionKey, data: unknown): Promise<Projekt | KundeProjekt>;
    setStatus(id: string, status: Vertragsstatus): Promise<{ projekt: Projekt; inviteSentTo?: string }>;
    /** The Projekt's change log, including its landlord's Vermieter changes and sign-ins. */
    audit(id: string): Promise<AuditEntry[]>;
    /** Admin only: the billing readiness checklist of one Projekt. */
    bereitschaft(id: string): Promise<Abrechnungsbereitschaft>;
    /**
     * Admin: registers a building for an existing landlord, or a new landlord with their first building in one step.
     * Field errors come back as `issues` with paths under `kunde.` or `projekt.`, named as in the form.
     */
    create(vermieter: NeuerVermieter, input: NeuesProjekt): Promise<{ id: string }>;
    /** Admin: fails while the building still has Mieter (Stromverträge). */
    remove(id: string): Promise<void>;
  };
  /** The Projekt's Wohnungen, which a Wohnung's meter points at. */
  wohnungen: {
    list(projektId: string): Promise<WohnungDaten[]>;
    create(projektId: string, input: WohnungInput): Promise<WohnungDaten>;
  };
  /** Onboarding step 2. A kunde sends ZaehlerKundeInput; only an admin may send the ZaehlerAdminInput fields. */
  zaehler: {
    list(projektId: string): Promise<ZaehlerDaten[]>;
    create(projektId: string, input: ZaehlerKundeInput | ZaehlerAdminInput): Promise<ZaehlerDaten>;
    update(projektId: string, zaehlerId: string, input: Partial<ZaehlerAdminInput>): Promise<ZaehlerDaten>;
    /** Fails while the Zähler has a Belegung or a Stromvertrag. */
    remove(projektId: string, zaehlerId: string): Promise<void>;
  };
  /** Tenants per Zähler, with history: a Mieterwechsel ends one Belegung and starts the next, nothing is deleted. */
  belegungen: {
    list(projektId: string): Promise<Belegung[]>;
    create(projektId: string, zaehlerId: string, input: BelegungInput): Promise<Belegung>;
    update(projektId: string, belegungId: string, input: Partial<BelegungInput>): Promise<Belegung>;
    beenden(projektId: string, belegungId: string, input: BelegungBeenden): Promise<Belegung>;
    mieterwechsel(projektId: string, zaehlerId: string, input: Mieterwechsel): Promise<{ beendet: Belegung; neu: Belegung }>;
  };
  /** Onboarding step 3. A new contract copies the standard conditions and prefills the Abschlag (berechneAbschlag). */
  stromvertraege: {
    list(projektId: string): Promise<Stromvertrag[]>;
    create(projektId: string, input: StromvertragAnlegen): Promise<Stromvertrag>;
    update(projektId: string, vertragId: string, input: Partial<StromvertragInput>): Promise<Stromvertrag>;
    /** Removes a contract entered by mistake; refused once invoices exist, and for a kunde once signed. The tenant stays. */
    remove(projektId: string, vertragId: string): Promise<void>;
  };
  /** Standard conditions of the Projekt. Only an admin may set pvAnteilPrognose. */
  konditionen: {
    get(projektId: string): Promise<StandardKonditionen>;
    save(projektId: string, input: StandardKonditionenInput | StandardKonditionenAdminInput): Promise<StandardKonditionen>;
    /** Copies the standard conditions into every running contract without abweichende Preise. */
    uebernehmen(projektId: string): Promise<{ aktualisiert: number }>;
  };
  /** Admin only: network, metering and Reststrom data the readiness check reads. */
  netzdaten: {
    get(projektId: string): Promise<Netzdaten>;
    save(projektId: string, input: Netzdaten): Promise<Netzdaten>;
  };
  /** Onboarding step 4. The landlord keeps the date and to-dos and reports completion; D4D sets the status. */
  installation: {
    get(projektId: string): Promise<Installation>;
    save(projektId: string, input: InstallationKundeInput): Promise<Installation>;
    melden(projektId: string): Promise<Installation>;
    /** Admin only. */
    setStatus(projektId: string, status: InstallationStatus): Promise<Installation>;
    /** Admin only. An empty string clears it. */
    setSendungsnummer(projektId: string, sendungsnummer: string): Promise<Installation>;
  };
  /** Admin only: the annual billing run per Projekt and year (decided 2026-12-07). */
  abrechnung: {
    uebersicht(jahr: number): Promise<AbrechnungUebersichtZeile[]>;
    detail(projektId: string, jahr: number): Promise<AbrechnungDetail>;
    update(projektId: string, jahr: number, input: AbrechnungslaufInput): Promise<AbrechnungDetail>;
    /** Both values null restores the defaults for the Zähler. */
    setZaehler(projektId: string, jahr: number, zaehlerId: string, input: AbrechnungZaehlerInput): Promise<AbrechnungDetail>;
    /** Writes one invoice per position and sets the year to "erstellt". */
    erstellen(projektId: string, jahr: number): Promise<AbrechnungDetail>;
    saveStand(projektId: string, input: ZaehlerstandInput): Promise<Zaehlerstand>;
    importStaende(projektId: string, input: ZaehlerstandImport): Promise<ZaehlerstandImportErgebnis>;
    deleteStand(projektId: string, standId: string): Promise<void>;
  };
  termine: {
    team(): Promise<TeamMember[]>;
    availability(personId: string): Promise<DayAvailability[]>;
    list(): Promise<Termin[]>;
    book(input: TerminInput): Promise<Termin>;
    cancel(id: string): Promise<void>;
  };
  chat: {
    history(): Promise<ChatMessage[]>;
    /** Streams progress through `onEvent`, resolves with the stored assistant message. */
    ask(question: string, onEvent: (e: ChatEvent) => void): Promise<ChatMessage>;
    feedback(messageId: string, value: "up" | "down" | null): Promise<void>;
    clear(): Promise<void>;
  };
  admin: {
    kunden(): Promise<KundeOption[]>;
    outbox(): Promise<OutboxMail[]>;
    invitations(): Promise<Invitation[]>;
    /** Sends a new invitation, or a fresh link when one is already open for the projekt. */
    invite(input: InvitationInput): Promise<Invitation>;
    /** Every change log entry across the portal, newest first, one page at a time. */
    audit(query: { actorRole?: Role; cursor?: string }): Promise<AuditPage>;
    /** Sends the invitation email to the landlord of the projekt, at the email stored for them. */
    sendInvite(projektId: string): Promise<{ email: string }>;
  };
  dev: {
    resetDemoData(): Promise<void>;
  };
}

export const api: Api = process.env.NEXT_PUBLIC_API_MODE === "http" ? httpApi : mockApi;
export { ApiError } from "./errors";
