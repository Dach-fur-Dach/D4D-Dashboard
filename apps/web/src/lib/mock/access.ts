import type { Projekt } from "@d4d/shared";
import { ApiError } from "@/lib/api/errors";
import { parseSession, SESSION_COOKIE, type Session } from "@/lib/session";

/** Simulated network latency. */
export const wait = (ms = 180 + Math.random() * 160) => new Promise((r) => setTimeout(r, ms));

export function readSession(): Session | null {
  const m = document.cookie.split("; ").find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  return parseSession(m?.slice(SESSION_COOKIE.length + 1));
}

export function need(): Session {
  const s = readSession();
  if (!s) throw new ApiError("unauthorized", "Bitte melden Sie sich an.");
  return s;
}

export function needAdmin(): Session {
  const s = need();
  if (s.role !== "admin" || !s.mfa) throw new ApiError("forbidden", "Kein Zugriff.");
  return s;
}

/** The mock mirrors requireProjectAccess(): a kunde only reaches their own projekt. */
export function accessible<P extends Projekt>(session: Session, projekte: P[], id: string): P {
  const p = projekte.find((x) => x.id === id);
  if (!p) throw new ApiError("notfound", "Projekt nicht gefunden.");
  if (session.role === "kunde" && p.ownerUserId !== session.uid) throw new ApiError("forbidden", "Kein Zugriff auf dieses Projekt.");
  return p;
}
