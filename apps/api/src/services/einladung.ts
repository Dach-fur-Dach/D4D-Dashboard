import { eq } from "drizzle-orm";
import type { Principal } from "../auth/principal";
import type { Config } from "../config";
import type { Db } from "../db/client";
import { kunde } from "../db/schema";
import { conflict, HttpError, notFound } from "../http/errors";
import { writeAudit } from "./audit";

interface InviteSettings {
  supabaseUrl: string;
  serviceRoleKey: string;
  webUrl: string;
}

/** Checked before anything else, so an unconfigured deployment answers the same for every Kunde. */
function inviteSettingsOf(config: Config): InviteSettings {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, WEB_URL } = config;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !WEB_URL) throw new HttpError(503, "einladung_nicht_konfiguriert");
  return { supabaseUrl: SUPABASE_URL, serviceRoleKey: SUPABASE_SERVICE_ROLE_KEY, webUrl: WEB_URL };
}

/** Supabase answers an invitation for an existing login with 422 email_exists (older versions: a message only). */
async function isExistingUser(res: Response): Promise<boolean> {
  const body = (await res.json().catch(() => ({}))) as { error_code?: string; code?: string; msg?: string };
  return body.error_code === "email_exists" || body.code === "email_exists" || /already been registered/i.test(body.msg ?? "");
}

/**
 * Supabase Auth admin API, called with fetch because the API has no supabase-js. Supabase creates the login and mails
 * the link; the "Invite user" template is a plain notice that points at WEB_URL/login: the landlord signs in there with an emailed code
 * and sets the password (docs/RUNBOOK.md Section 7).
 */
async function sendSupabaseInvite(settings: InviteSettings, email: string): Promise<void> {
  const url = new URL("/auth/v1/invite", settings.supabaseUrl);
  url.searchParams.set("redirect_to", new URL("/login", settings.webUrl).toString());
  const res = await fetch(url, {
    method: "POST",
    headers: { apikey: settings.serviceRoleKey, authorization: `Bearer ${settings.serviceRoleKey}`, "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  if (res.ok) return;
  if (res.status === 429) throw new HttpError(429, "mail_limit");
  if (await isExistingUser(res)) throw conflict("konto_existiert");
  throw new HttpError(502, "einladung_fehlgeschlagen");
}

/** Sends a new invitation, or a fresh one while the last link is unused. A linked Kunde uses "Passwort vergessen" instead. */
export async function inviteKunde(db: Db, config: Config, actor: Principal, kundeId: string): Promise<{ email: string }> {
  const settings = inviteSettingsOf(config);
  const [row] = await db.select({ email: kunde.email, userId: kunde.userId }).from(kunde).where(eq(kunde.id, kundeId));
  if (!row) throw notFound();
  if (row.userId) throw conflict("konto_existiert");
  if (!row.email) throw conflict("keine_email");
  await sendSupabaseInvite(settings, row.email);
  await writeAudit(db, actor, { entitaet: "kunde", entitaetId: kundeId, projektId: null, aktion: "aendern", changes: ["einladung"] });
  return { email: row.email };
}
