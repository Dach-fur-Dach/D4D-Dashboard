import type { Role } from "@d4d/shared";

/**
 * A routing hint, never authorization. Client code writes it after sign-in, so it cannot be HttpOnly, and anyone can
 * forge it: a forged admin value only renders admin page shells, because every data call needs a token the API
 * verifies, with the role read from `profile` and aal2 for admins. Threat model O3 lists what replacing it needs.
 * `mfa` means "this session satisfies the 2FA policy" (always true for kunde, TOTP-verified for admin).
 */
export const SESSION_COOKIE = "d4d_mock_session";

/** Cookie attributes for the routing hint: Secure on HTTPS so it never travels in clear text. */
export function cookieAttributes(maxAge?: number): string {
  const secure = typeof location !== "undefined" && location.protocol === "https:" ? "; Secure" : "";
  return `; path=/${maxAge === undefined ? "" : `; max-age=${maxAge}`}; SameSite=Lax${secure}`;
}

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
