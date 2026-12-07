import { extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { auditAktion, auditEntitaet, userRole } from "../db/schema";

extendZodWithOpenApi(z);

const id = z.string().uuid();
const timestamp = z.string().datetime({ offset: true });
const journeyStep = z.number().int().min(1).max(6).nullable().openapi({ description: "Journey step 1 to 6 on the Dashboard; null while D4D has not set it" });

/** Database rows the API returns as they are. Their columns are documented in docs/DATABASE.md, not repeated here. */
const bereitschaftSummary = z
  .object({
    status: z.enum(["bereit", "offen"]),
    offeneBlocker: z.number().int().nonnegative(),
    warnungen: z.number().int().nonnegative(),
  })
  .openapi("BereitschaftSummary", { description: "Abrechnungsbereitschaft badge: bereit once no blocker check is open" });

const row = (name: string, table: string, extra: z.ZodRawShape = {}) =>
  z.object({ id, ...extra }).passthrough().openapi(name, { description: `A row of \`${table}\`, columns as in docs/DATABASE.md` });

const lastChange = z
  .object({ at: timestamp, actorEmail: z.string(), actorRole: z.enum(userRole.enumValues) })
  .nullable()
  .openapi("LastChange", { description: "Newest audit entry of the Projekt, its landlord's Kunde record or the landlord's sign-ins; null when there is none" });

export const schemas = {
  error: z
    .object({
      error: z.string().openapi({ description: "Code from the catalogue in docs/API.md Section 3" }),
      issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
      constraint: z.string().optional(),
    })
    .openapi("Error"),
  kunde: row("Kunde", "kunde"),
  kundeListItem: row("KundeListItem", "kunde", { konto: z.enum(["aktiv", "keine_einladung"]) }),
  projekt: row("Projekt", "projekt"),
  projektSummary: row("ProjektSummary", "projekt", { wohnungCount: z.number().int(), zaehlerCount: z.number().int(), zuletztGeaendert: lastChange, bereitschaft: bereitschaftSummary }),
  kundeProjekt: z
    .object({ id, schritt: journeyStep, schrittLabel: z.string().nullable(), portalFreigeschaltet: z.boolean() })
    .passthrough()
    .openapi("KundeProjekt", { description: "What a kunde receives: an allowlist of `projekt` columns, no Vertragsstatus, gateway or contract fields" }),
  kundeProjektSummary: z
    .object({ id, schritt: journeyStep, schrittLabel: z.string().nullable(), portalFreigeschaltet: z.boolean(), wohnungCount: z.number().int(), zaehlerCount: z.number().int() })
    .passthrough()
    .openapi("KundeProjektSummary", { description: "A kunde's building in the list, without the Vertragsstatus" }),
  wohnung: row("Wohnung", "wohnung"),
  zaehler: row("Zaehler", "zaehler"),
  stromvertrag: row("Stromvertrag", "stromvertrag"),
  belegung: row("Belegung", "belegung"),
  abrechnung: row("Abrechnung", "abrechnung"),
  zaehlerstand: row("Zaehlerstand", "zaehlerstand"),
  abrechnungUebersichtZeile: z
    .object({ projektId: id, jahr: z.number().int(), status: z.enum(["offen", "in_bearbeitung", "erstellt", "verschickt"]), positionen: z.number().int(), bereit: z.number().int(), saldo: z.number() })
    .passthrough()
    .openapi("AbrechnungUebersichtZeile", { description: "One Projekt's billing year in the overview; saldo is Abschläge minus Kosten (positive: Gutschrift)" }),
  abrechnungDetail: z
    .object({ projektId: id, jahr: z.number().int(), positionen: z.array(z.object({ vertragId: id, probleme: z.array(z.string()) }).passthrough()) })
    .passthrough()
    .openapi("AbrechnungDetail", { description: "A Projekt's billing year: positions computed per Stromvertrag (AbrechnungsPosition in packages/shared), readings, overrides and the invoices already written" }),
  zaehlerstandImportErgebnis: z
    .object({ gespeichert: z.number().int(), nichtGefunden: z.array(z.string()) })
    .openapi("ZaehlerstandImportErgebnis", { description: "Saved readings and the meter numbers that matched no Zähler of the Projekt" }),
  mieterwechsel: z
    .object({
      beendet: z.object({ id }).passthrough(),
      neu: z.object({ id }).passthrough(),
      vertragBeendet: z.object({ id }).passthrough().nullable(),
      vertragNeu: z.object({ id }).passthrough(),
    })
    .openapi("Mieterwechsel", { description: "The ended and the new `belegung` row, the ended `stromvertrag` (null when none ran) and the new one" }),
  uebersicht: z
    .object({
      projekte: z.array(z.object({ id, zuletztGeaendert: lastChange, bereitschaft: bereitschaftSummary }).passthrough()),
      kunden: z.array(z.object({ id }).passthrough()),
      wohnungen: z.array(z.object({ id }).passthrough()),
      zaehler: z.array(z.object({ id }).passthrough()),
      stromvertraege: z.array(z.object({ id }).passthrough()),
      belegungen: z.array(z.object({ id }).passthrough()),
    })
    .openapi("Uebersicht"),
  abrechnungsbereitschaft: bereitschaftSummary
    .extend({
      projektId: id,
      checks: z.array(
        z.object({
          key: z.string(),
          label: z.string(),
          status: z.enum(["ok", "offen", "warnung"]).openapi({ description: "offen: a failed blocker; warnung: a failed check that does not block" }),
          detail: z.string(),
          section: z.string().nullable().openapi({ description: "Admin detail page section to fix it in, or null" }),
        }),
      ),
    })
    .openapi("Abrechnungsbereitschaft"),
  auditEntry: z
    .object({
      id,
      at: timestamp,
      entitaet: z.enum(auditEntitaet.enumValues),
      entitaetId: id,
      projektId: id.nullable(),
      aktion: z.enum(auditAktion.enumValues),
      actorUserId: id.nullable(),
      actorEmail: z.string(),
      actorRole: z.enum(userRole.enumValues),
      changes: z.array(z.string()).openapi({ description: "Field names only, never values" }),
    })
    .openapi("AuditEntry"),
  me: z
    .object({
      userId: id,
      email: z.string().nullable(),
      role: z.enum(userRole.enumValues),
      mfa: z.boolean(),
      kunde: z.object({ id }).passthrough().nullable(),
    })
    .openapi("Me"),
  anmeldeStatus: z
    .object({ status: z.enum(["passwort", "erstanmeldung", "unbekannt"]) })
    .openapi("AnmeldeStatus", { description: "passwort: show the password field. erstanmeldung: send the first-login code. unbekannt: no access" }),
  demoPersona: z.object({ persona: z.string(), label: z.string(), email: z.string(), role: z.enum(userRole.enumValues) }).openapi("DemoPersona"),
  token: z.object({ accessToken: z.string(), tokenType: z.literal("bearer"), expiresIn: z.number().int() }).openapi("Token"),
  einladung: z.object({ email: z.string() }).openapi("Einladung", { description: "The address Supabase sent the invitation to" }),
  health: z.object({ ok: z.literal(true) }).openapi("Health"),
};

/** The shape a list route answers with when the request carries `limit` or `cursor`. */
export const pageOf = (name: string, item: z.ZodTypeAny) =>
  z
    .object({
      items: z.array(item),
      nextCursor: z.string().nullable().openapi({ description: "Pass as `cursor` for the next page; null on the last page" }),
    })
    .openapi(name);
