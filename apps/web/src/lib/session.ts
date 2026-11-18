import type { Role } from "@d4d/shared";

/**
 * A plain, readable cookie that only drives page routing in middleware and server layouts. It grants no data access:
 * the API checks the Supabase token and the role in `profile` on every request. To be replaced before production.
 * `mfa` means "this session satisfies the 2FA policy" (always true for kunde, TOTP-verified for admin).
 */
export const SESSION_COOKIE = "d4d_mock_session";

export interface Session {
  uid: string;
  email: string;
  name: string;
  role: Role;
  mfa: boolean;
}

export function parseSession(raw: string | undefined | null): Session | null {
  if (!raw) return null;
  for (const candidate of [raw, safeDecode(raw)]) {
    try {
      const v = JSON.parse(candidate) as Partial<Session>;
      if (
        typeof v.uid === "string" &&
        typeof v.email === "string" &&
        typeof v.name === "string" &&
        (v.role === "kunde" || v.role === "admin") &&
        typeof v.mfa === "boolean"
      ) {
        return v as Session;
      }
    } catch {
      /* try next */
    }
  }
  return null;
}

function safeDecode(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function homeFor(s: Session) {
  if (s.role === "admin") return s.mfa ? "/admin" : "/admin/2fa";
  return "/uebersicht";
}
