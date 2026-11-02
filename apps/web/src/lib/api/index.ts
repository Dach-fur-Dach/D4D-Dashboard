import type {
  AuditEntry,
  ChatEvent,
  ChatMessage,
  DayAvailability,
  TeamMember,
  Termin,
  TerminInput,
  KundeProjekt,
  OutboxMail,
  Projekt,
  ProjektListItem,
  SectionKey,
  SessionUser,
  Vertragsstatus,
} from "@d4d/shared";
import { mockApi } from "@/lib/mock/api";

export type LoginResult =
  | { status: "ok"; user: SessionUser }
  | { status: "totp_required" }
  | { status: "totp_enrollment_required" };

/**
 * The contract the UI depends on. `mockApi` implements it against localStorage.
 * The Hono backend (apps/api) will get an `httpApi` with this exact shape; pages never change.
 */
export interface Api {
  session: {
    login(email: string, password: string): Promise<LoginResult>;
    verifyTotp(code: string): Promise<SessionUser>;
    enrollTotp(): Promise<{ secret: string }>;
    confirmTotp(code: string): Promise<SessionUser>;
    logout(): Promise<void>;
  };
  projekte: {
    mine(): Promise<KundeProjekt>;
    list(): Promise<ProjektListItem[]>;
    get(id: string): Promise<Projekt | KundeProjekt>;
    saveSection(id: string, key: SectionKey, data: unknown): Promise<Projekt | KundeProjekt>;
    setStatus(id: string, status: Vertragsstatus): Promise<{ projekt: Projekt; inviteSentTo?: string }>;
    audit(id: string): Promise<AuditEntry[]>;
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
    outbox(): Promise<OutboxMail[]>;
  };
  dev: {
    resetDemoData(): Promise<void>;
  };
}

export const api: Api = mockApi;
export { ApiError } from "./errors";
