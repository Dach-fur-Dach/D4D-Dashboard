import { createClient, type AuthError, type SupabaseClient } from "@supabase/supabase-js";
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

const INVALID_CODE = "Der Code ist falsch oder abgelaufen. Bitte prüfen Sie die E-Mail oder fordern Sie einen neuen Code an.";

/** A login made by D4D's invitation is still unconfirmed, and its code is then an invite or signup code, so each type is tried. */
const CODE_TYPES = ["email", "invite", "signup"] as const;

/** Exchanges the six-digit code from the email for a session (aal1). The code works once. */
export async function verifyEmailCode(email: string, code: string): Promise<{ userId: string; email: string }> {
  for (const type of CODE_TYPES) {
    const { data, error } = await client().auth.verifyOtp({ email: email.trim(), token: code.trim(), type });
    if (!error && data.user?.email) return { userId: data.user.id, email: data.user.email };
    if (error?.status === 429) throw new ApiError("validation", "Zu viele Versuche. Bitte warten Sie einen Moment.");
  }
  throw new ApiError("invalid_code", INVALID_CODE);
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
