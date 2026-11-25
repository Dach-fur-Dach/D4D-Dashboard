import type {
  AuditEntry,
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
  Projekt,
  ProjektListItem,
  ProjektSummary,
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
    audit(id: string): Promise<AuditEntry[]>;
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
  };
  dev: {
    resetDemoData(): Promise<void>;
  };
}

export const api: Api = process.env.NEXT_PUBLIC_API_MODE === "http" ? httpApi : mockApi;
export { ApiError } from "./errors";
