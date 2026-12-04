import { sql } from "drizzle-orm";
import type { Config } from "../config";
import type { Db } from "../db/client";
import { kunde } from "../db/schema";
import { HttpError } from "../http/errors";

/** What the login page shows after the email: the password field, the first-login code, or "no access". */
export type AnmeldeStatus = "passwort" | "erstanmeldung" | "unbekannt";

interface AuthSettings {
  supabaseUrl: string;
  serviceRoleKey: string;
}

/** A Supabase answer slower than this ends the request with 502 instead of holding it open. */
const SUPABASE_TIMEOUT_MS = 10_000;

function authSettingsOf(config: Config): AuthSettings {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = config;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new HttpError(503, "anmeldung_nicht_konfiguriert");
  return { supabaseUrl: SUPABASE_URL, serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY };
}

/** Reads auth.users through a database function: the API role has no access to Supabase's auth schema (migration 0006). */
async function findLogin(db: Db, email: string) {
  const result = await db.execute<{ user_id: string; has_password: boolean; role: "kunde" | "admin" | null }>(
    sql`SELECT user_id, has_password, role FROM public.anmelde_login(${email})`,
  );
  const [row] = result.rows;
  return row && { userId: row.user_id, hasPassword: row.has_password, role: row.role };
}

async function findKunde(db: Db, email: string) {
  const [row] = await db.select({ userId: kunde.userId }).from(kunde).where(sql`lower(${kunde.email}) = ${email}`);
  return row;
}

/**
 * Known means: a login with a profile (admin or linked landlord), or a Kunde whose email this is and that is not linked
 * to another login. Only Kunden get the first-login code; an admin without a password is created by D4D staff directly.
 * The answer reveals whether an email belongs to a customer: accepted by P1a6 (docs/DECISIONS.md 2026-12-04), rate limited.
 */
export async function anmeldeStatus(db: Db, email: string): Promise<AnmeldeStatus> {
  const [login, k] = await Promise.all([findLogin(db, email), findKunde(db, email)]);
  const kundeOpen = k !== undefined && (k.userId === null || k.userId === login?.userId);
  if (login?.hasPassword) return login.role || kundeOpen ? "passwort" : "unbekannt";
  if (login?.role === "admin") return "unbekannt";
  return kundeOpen ? "erstanmeldung" : "unbekannt";
}

async function callSupabase(settings: AuthSettings, path: string, body: unknown): Promise<Response> {
  try {
    return await fetch(new URL(path, settings.supabaseUrl), {
      method: "POST",
      headers: { apikey: settings.serviceRoleKey, authorization: `Bearer ${settings.serviceRoleKey}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    });
  } catch {
    throw new HttpError(502, "code_fehlgeschlagen");
  }
}

/**
 * Supabase sends codes only to existing logins (sign-ups are off), so a first-time Kunde gets one here, without a password.
 * It is created confirmed so the plain email code works; it still cannot sign in without that code, and linking to the Kunde
 * happens only after a session exists.
 */
async function ensureLogin(settings: AuthSettings, email: string): Promise<void> {
  const res = await callSupabase(settings, "/auth/v1/admin/users", { email, email_confirm: true });
  if (res.ok) return;
  const body = (await res.json().catch(() => ({}))) as { error_code?: string; code?: string };
  if (res.status === 422 && (body.error_code === "email_exists" || body.code === "email_exists")) return;
  throw new HttpError(502, "code_fehlgeschlagen");
}

/** The "Magic Link" template carries the six-digit {{ .Token }} (docs/RUNBOOK.md Section 7). */
async function sendOtp(settings: AuthSettings, email: string): Promise<void> {
  const res = await callSupabase(settings, "/auth/v1/otp", { email, create_user: false });
  if (res.ok) return;
  if (res.status === 429) throw new HttpError(429, "mail_limit");
  throw new HttpError(502, "code_fehlgeschlagen");
}

/**
 * Emails a sign-in code for the first login or a forgotten password. The code proves the inbox; the web then signs in
 * with it and sets the password. Unknown emails get 404, which the status route already reveals. Admins never get a code:
 * an inbox alone must not open an admin session, so D4D staff reset admin passwords. `allow` charges the per-email limit,
 * and runs only for emails that can receive a code, so unknown addresses cannot use up a customer's budget.
 */
export async function sendAnmeldeCode(db: Db, config: Config, email: string, allow: () => boolean): Promise<void> {
  const settings = authSettingsOf(config);
  const [status, login] = await Promise.all([anmeldeStatus(db, email), findLogin(db, email)]);
  if (status === "unbekannt" || login?.role === "admin") throw new HttpError(404, "unbekannt");
  if (!allow()) throw new HttpError(429, "mail_limit");
  if (status === "erstanmeldung") await ensureLogin(settings, email);
  await sendOtp(settings, email);
}
