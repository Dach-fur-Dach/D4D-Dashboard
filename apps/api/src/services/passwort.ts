import { ZodError } from "zod";
import type { Principal } from "../auth/principal";
import type { Config } from "../config";
import type { Db } from "../db/client";
import { forbidden, HttpError } from "../http/errors";
import type { PasswortAenderungInput } from "../validation/inputs";
import { writeAudit } from "./audit";

interface AuthAdminSettings {
  supabaseUrl: string;
  serviceRoleKey: string;
}

/** A Supabase answer slower than this ends the request with 502 instead of holding it open. */
const SUPABASE_TIMEOUT_MS = 10_000;

function authAdminSettingsOf(config: Config): AuthAdminSettings {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = config;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) throw new HttpError(503, "passwort_nicht_konfiguriert");
  return { supabaseUrl: SUPABASE_URL, serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY };
}

/** Same body as a Zod failure, so the web shows the message under the field it belongs to. */
const fieldError = (field: keyof PasswortAenderungInput, message: string) => new ZodError([{ code: "custom", path: [field], message }]);

async function callSupabase(settings: AuthAdminSettings, path: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(new URL(path, settings.supabaseUrl), { ...init, signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS) });
  } catch {
    throw new HttpError(502, "passwort_fehlgeschlagen");
  }
}

/** Ends the session the password check opened. Best effort: an access token left over expires on its own. */
async function endCheckSession(settings: AuthAdminSettings, res: Response): Promise<void> {
  const body = (await res.json().catch(() => ({}))) as { access_token?: unknown };
  if (typeof body.access_token !== "string") return;
  await callSupabase(settings, "/auth/v1/logout?scope=local", {
    method: "POST",
    headers: { apikey: settings.serviceRoleKey, authorization: `Bearer ${body.access_token}` },
  }).catch(() => undefined);
}

/**
 * Supabase's updateUser does not ask for the old password, so the check runs here, on the server, with a password
 * sign-in. A stolen session token alone therefore cannot change the password through this route.
 */
async function verifyCurrentPassword(settings: AuthAdminSettings, email: string, password: string): Promise<void> {
  const res = await callSupabase(settings, "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: settings.serviceRoleKey, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (res.ok) return endCheckSession(settings, res);
  if (res.status === 429) throw new HttpError(429, "rate_limited");
  if (res.status === 400) throw fieldError("aktuellesPasswort", "Das aktuelle Passwort ist falsch.");
  throw new HttpError(502, "passwort_fehlgeschlagen");
}

async function storeNewPassword(settings: AuthAdminSettings, userId: string, password: string): Promise<void> {
  const res = await callSupabase(settings, `/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: "PUT",
    headers: { apikey: settings.serviceRoleKey, authorization: `Bearer ${settings.serviceRoleKey}`, "content-type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (res.ok) return;
  if (res.status === 422) throw fieldError("neuesPasswort", "Dieses Passwort ist zu schwach. Bitte wählen Sie ein längeres Passwort.");
  throw new HttpError(502, "passwort_fehlgeschlagen");
}

/** Changes the signed-in user's own password and records it in the audit log, without any password value. */
export async function changeOwnPassword(db: Db, config: Config, actor: Principal, input: PasswortAenderungInput): Promise<void> {
  const settings = authAdminSettingsOf(config);
  if (!actor.email) throw forbidden();
  await verifyCurrentPassword(settings, actor.email, input.aktuellesPasswort);
  await storeNewPassword(settings, actor.userId, input.neuesPasswort);
  await writeAudit(db, actor, { entitaet: "anmeldung", entitaetId: actor.userId, projektId: null, aktion: "aendern", changes: ["passwort"] });
}
