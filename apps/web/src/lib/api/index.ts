import type {
  Abrechnungsbereitschaft,
  AuditEntry,
  AuditPage,
  ChatEvent,
  ChatMessage,
  DayAvailability,
  Invitation,
  InvitationInput,
  InvitationPreview,
  TeamMember,
  Termin,
  TerminInput,
  KundeOption,
  KundeProjekt,
  NeuerKunde,
  NeuesProjekt,
  OutboxMail,
  PasswordLinkType,
  Projekt,
  ProjektListItem,
  ProjektSummary,
  Role,
  SectionKey,
  SessionUser,
  Vertragsstatus,
} from "@d4d/shared";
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
    /** Opens an invitation or reset link from an email. Afterwards the person is signed in and must set a password. */
    openPasswordLink(tokenHash: string, type: PasswordLinkType): Promise<{ email: string }>;
    /** Sets the password after `openPasswordLink` and starts the session like a normal sign-in. */
    setPassword(password: string): Promise<LoginResult>;
    /** Always resolves the same way, whether the account exists or not. `demoLink` only in mock mode. */
    requestPasswordReset(email: string): Promise<{ demoLink?: string }>;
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
    /** Admin: registers a building for an existing landlord. */
    create(kundeId: string, input: NeuesProjekt): Promise<{ id: string }>;
    /** Admin: fails while the building still has Mieter (Stromverträge). */
    remove(id: string): Promise<void>;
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
    createKunde(input: NeuerKunde): Promise<KundeOption>;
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
