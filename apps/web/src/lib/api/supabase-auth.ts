import { createClient, type AuthError, type SupabaseClient } from "@supabase/supabase-js";
import type { PasswordLinkType } from "@d4d/shared";
import { ApiError } from "./errors";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Null when no Supabase project is configured: the web app then signs in with the API's local demo logins. */
export const supabase: SupabaseClient | null = url && publishableKey ? createClient(url, publishableKey) : null;

function client(): SupabaseClient {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

/** supabase-js refreshes the token in the background, so it is read fresh for every request. */
export async function supabaseAccessToken(): Promise<string | undefined> {
  return (await client().auth.getSession()).data.session?.access_token;
}

export async function signInWithPassword(email: string, password: string): Promise<{ userId: string; email: string }> {
  const { data, error } = await client().auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.user) throw new ApiError("invalid_credentials", "E-Mail-Adresse oder Passwort ist falsch.");
  return { userId: data.user.id, email: data.user.email ?? email.trim() };
}

export async function signOut() {
  await supabase?.auth.signOut();
}

const INVALID_LINK = "Dieser Link ist ungültig oder abgelaufen. Bitte fordern Sie einen neuen Link an.";

/** Exchanges the token_hash of an invitation or reset email for a session. A link works once. */
export async function verifyPasswordLink(tokenHash: string, type: PasswordLinkType): Promise<{ userId: string; email: string }> {
  const { data, error } = await client().auth.verifyOtp({ token_hash: tokenHash, type });
  if (error || !data.user?.email) throw new ApiError("notfound", INVALID_LINK);
  return { userId: data.user.id, email: data.user.email };
}

export async function currentUser(): Promise<{ userId: string; email: string }> {
  const { data, error } = await client().auth.getUser();
  if (error || !data.user?.email) throw new ApiError("unauthorized", "Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an.");
  return { userId: data.user.id, email: data.user.email };
}

const PASSWORD_ERRORS: Record<string, [ApiError["code"], string]> = {
  same_password: ["validation", "Das neue Passwort muss sich vom bisherigen unterscheiden."],
  weak_password: ["validation", "Dieses Passwort ist zu schwach. Bitte wählen Sie ein längeres Passwort."],
  insufficient_aal: ["forbidden", "Dafür ist eine Anmeldung mit Zwei-Faktor-Code nötig. Bitte melden Sie sich mit Code an und versuchen Sie es erneut."],
  reauthentication_needed: ["forbidden", "Bitte melden Sie sich ab und setzen Sie Ihr Passwort über „Passwort vergessen?“ neu."],
  session_not_found: ["unauthorized", "Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an."],
  session_expired: ["unauthorized", "Ihre Sitzung ist abgelaufen. Bitte melden Sie sich erneut an."],
  over_request_rate_limit: ["validation", "Zu viele Versuche. Bitte warten Sie einen Moment."],
};

function passwordError(error: AuthError): ApiError {
  const [code, message] = PASSWORD_ERRORS[error.code ?? ""] ?? ["validation", "Das Passwort konnte nicht gespeichert werden. Bitte versuchen Sie es erneut."];
  return new ApiError(code, message);
}

export async function updatePassword(password: string): Promise<void> {
  const { error } = await client().auth.updateUser({ password });
  if (error) throw passwordError(error);
}

/**
 * Checks a password with a separate client that stores nothing, so the signed-in session (and an admin's aal2) stays
 * as it is. The check's own session is ended right away.
 */
export async function isCurrentPassword(email: string, password: string): Promise<boolean> {
  if (!url || !publishableKey) throw new Error("Supabase is not configured");
  const check = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "d4d-password-check" },
  });
  const { error } = await check.auth.signInWithPassword({ email, password });
  if (error) return false;
  await check.auth.signOut({ scope: "local" });
  return true;
}

/** Errors are swallowed except the rate limit, so the answer never reveals whether the account exists. */
export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await client().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/passwort-setzen` });
  if (error?.status === 429) throw new ApiError("validation", "Zu viele Anfragen. Bitte warten Sie einige Minuten.");
}

async function factors() {
  const { data, error } = await client().auth.mfa.listFactors();
  if (error) throw new ApiError("unauthorized", "Bitte melden Sie sich erneut an.");
  return data;
}

/** True when the login already has a confirmed authenticator app. */
export async function hasVerifiedTotp(): Promise<boolean> {
  return (await factors()).totp.length > 0;
}

/** The factor whose QR code is on screen, so confirming checks exactly that one. A reload starts the setup again. */
let enrollingFactorId: string | undefined;

/** Starts a TOTP enrollment. Unfinished attempts are removed first, so a reload can always start over. */
export async function enrollTotp(): Promise<{ secret: string; qrCode: string }> {
  for (const f of (await factors()).all) {
    if (f.factor_type === "totp" && f.status === "unverified") await client().auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await client().auth.mfa.enroll({ factorType: "totp" });
  if (error) throw new ApiError("validation", "Die Einrichtung konnte nicht gestartet werden. Bitte versuchen Sie es erneut.");
  enrollingFactorId = data.id;
  return { secret: data.totp.secret, qrCode: data.totp.qr_code };
}

/** Checks a code against the confirmed factor, or against the one just set up. Supabase then issues an aal2 token. */
export async function verifyTotp(code: string, during: "sign-in" | "enrollment") {
  const factorId = during === "sign-in" ? (await factors()).totp[0]?.id : enrollingFactorId;
  if (!factorId) {
    throw new ApiError("invalid_code", during === "sign-in" ? "Für dieses Konto ist keine Authenticator-App eingerichtet." : "Bitte starten Sie die Einrichtung erneut.");
  }
  const { error } = await client().auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw new ApiError("invalid_code", "Der Code ist falsch oder abgelaufen.");
  if (during === "enrollment") enrollingFactorId = undefined;
}
