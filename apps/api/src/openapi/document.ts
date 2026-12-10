import { OpenApiGeneratorV31, OpenAPIRegistry, type ResponseConfig, type RouteConfig } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";
import { fehlermeldungSchema } from "@d4d/shared";
import {
  abrechnungslaufInput,
  abrechnungUebersichtQuery,
  abrechnungZaehlerInput,
  belegungBeendenInput,
  belegungCreateInput,
  belegungUpdateInput,
  installationMeldenInput,
  konditionenUebernehmenInput,
  mieterwechselInput,
  anmeldungEmailInput,
  kundeAdminUpdateInput,
  kundeCreateInput,
  kundeSelfUpdateInput,
  passwortAenderungInput,
  projektAdminUpdateInput,
  projektCreateInput,
  projektMitKundeCreateInput,
  stromvertragCreateInput,
  stromvertragUpdateInput,
  auditListQuery,
  wohnungInput,
  zaehlerAdminCreateInput,
  zaehlerAdminUpdateInput,
  zaehlerstandCreateInput,
  zaehlerstandImportInput,
} from "../validation/inputs";
import { demoLoginInput } from "../routes/demo";
import { pageQuery } from "../validation/pagination";
import { pageOf, schemas } from "./schemas";

type Access = "public" | "signed in" | "kunde" | "admin" | "kunde, admin";

type RouteSpec = {
  method: RouteConfig["method"];
  /** Express style (`:projektId`), relative to the API prefix unless it starts with `/health`. */
  path: string;
  access: Access;
  summary: string;
  body?: z.ZodTypeAny;
  /** Query parameters besides `limit` and `cursor`. */
  query?: z.AnyZodObject;
  /** Set on list routes that page when `limit` or `cursor` is given: the unpaginated item and the page object. */
  paged?: { item: z.ZodTypeAny; page: z.ZodTypeAny };
  response?: z.ZodTypeAny;
  status?: 200 | 201 | 204;
};

const P = "/projekte/:projektId";
const list = (item: z.ZodTypeAny) => z.array(item);
const auditPaged = { item: schemas.auditEntry, page: pageOf("AuditEntryPage", schemas.auditEntry) };

const ROUTES: RouteSpec[] = [
  { method: "get", path: "/me", access: "kunde, admin", summary: "Role, MFA state, own Kunde record", response: schemas.me },
  { method: "get", path: "/kunde", access: "kunde", summary: "Own contact, billing address, tax status", response: schemas.kunde },
  { method: "patch", path: "/kunde", access: "kunde", summary: "Change own Kunde (not the email)", body: kundeSelfUpdateInput, response: schemas.kunde },
  { method: "get", path: "/projekte", access: "kunde", summary: "Own buildings with counts, journey step and portal unlock", response: list(schemas.kundeProjektSummary) },
  { method: "post", path: "/anmeldung/status", access: "public", summary: "Login step one: whether the email signs in with a password, needs the first-login code, or has no access (strict rate limit)", body: anmeldungEmailInput, response: schemas.anmeldeStatus },
  { method: "post", path: "/anmeldung/code", access: "public", summary: "Email a sign-in code for the first login or a forgotten password (strict rate limit, 5 per email and hour)", body: anmeldungEmailInput, status: 204 },
  { method: "post", path: "/konto/verknuepfen", access: "signed in", summary: "Link a new login to the Kunde with the same email", response: schemas.kunde, status: 201 },
  { method: "post", path: "/konto/anmeldung", access: "kunde, admin", summary: "Record a sign-in in the audit log, at most once per user within 30 minutes", status: 204 },
  { method: "post", path: "/konto/passwort", access: "kunde, admin", summary: "Change the own password after checking the current one on the server (strict rate limit)", body: passwortAenderungInput, status: 204 },
  { method: "post", path: "/fehlermeldungen", access: "kunde, admin", summary: "Mail a bug report with an optional screenshot to D4D (strict rate limit, body up to 6 MB, 503 when mail is not configured)", body: fehlermeldungSchema, status: 204 },

  { method: "get", path: P, access: "kunde, admin", summary: "One Projekt. A kunde receives the KundeProjekt view", response: z.union([schemas.projekt, schemas.kundeProjekt]) },
  { method: "patch", path: P, access: "kunde, admin", summary: "Change a Projekt. A kunde may send a subset of these fields only and receives the KundeProjekt view", body: projektAdminUpdateInput, response: z.union([schemas.projekt, schemas.kundeProjekt]) },
  { method: "get", path: `${P}/wohnungen`, access: "kunde, admin", summary: "Wohnungen of the Projekt", response: list(schemas.wohnung) },
  { method: "post", path: `${P}/wohnungen`, access: "kunde, admin", summary: "Add a Wohnung", body: wohnungInput, response: schemas.wohnung, status: 201 },
  { method: "patch", path: `${P}/wohnungen/:wohnungId`, access: "kunde, admin", summary: "Rename a Wohnung", body: wohnungInput, response: schemas.wohnung },
  { method: "delete", path: `${P}/wohnungen/:wohnungId`, access: "kunde, admin", summary: "Delete a Wohnung (409 while contracts exist)", status: 204 },
  { method: "get", path: `${P}/zaehler`, access: "kunde, admin", summary: "Zähler of the Projekt", response: list(schemas.zaehler) },
  { method: "post", path: `${P}/zaehler`, access: "kunde, admin", summary: "Add a Zähler. A kunde may not send zaehlernummerD4d or melo", body: zaehlerAdminCreateInput, response: schemas.zaehler, status: 201 },
  { method: "patch", path: `${P}/zaehler/:zaehlerId`, access: "kunde, admin", summary: "Change a Zähler. A kunde may not send zaehlernummerD4d or melo", body: zaehlerAdminUpdateInput, response: schemas.zaehler },
  { method: "delete", path: `${P}/zaehler/:zaehlerId`, access: "kunde, admin", summary: "Delete a Zähler", status: 204 },
  { method: "get", path: `${P}/stromvertraege`, access: "kunde, admin", summary: "Stromverträge of the Projekt", response: list(schemas.stromvertrag) },
  { method: "post", path: `${P}/stromvertraege`, access: "kunde, admin", summary: "Add a Stromvertrag for a Zähler (missing prices come from the standard conditions)", body: stromvertragCreateInput, response: schemas.stromvertrag, status: 201 },
  { method: "patch", path: `${P}/stromvertraege/:vertragId`, access: "kunde, admin", summary: "Change or end a Stromvertrag", body: stromvertragUpdateInput, response: schemas.stromvertrag },
  { method: "delete", path: `${P}/stromvertraege/:vertragId`, access: "kunde, admin", summary: "Delete a Stromvertrag entered by mistake; 409 in_use once invoices exist, 409 vertrag_unterschrieben for a kunde on a signed one. The Belegung stays", status: 204 },
  { method: "post", path: `${P}/konditionen/uebernehmen`, access: "kunde, admin", summary: "Copy the standard conditions into every running contract without preiseAbweichend and recalculate non-manual Abschläge", body: konditionenUebernehmenInput, response: z.object({ aktualisiert: z.number().int() }) },
  { method: "post", path: `${P}/stromvertraege/:vertragId/anonymisieren`, access: "admin", summary: "Anonymise the tenant (Belegung) of an ended Stromvertrag", response: schemas.belegung },
  { method: "get", path: `${P}/belegungen`, access: "kunde, admin", summary: "Tenant history of every Zähler of the Projekt", response: list(schemas.belegung) },
  { method: "post", path: `${P}/zaehler/:zaehlerId/belegungen`, access: "kunde, admin", summary: "First tenant of a Zähler (409 while one lives there). Takes over the Zähler's unsigned draft contract", body: belegungCreateInput, response: schemas.belegung, status: 201 },
  { method: "patch", path: `${P}/belegungen/:belegungId`, access: "kunde, admin", summary: "Correct a tenant's data (409 once anonymised)", body: belegungUpdateInput, response: schemas.belegung },
  { method: "post", path: `${P}/belegungen/:belegungId/beenden`, access: "kunde, admin", summary: "Tenant moves out without a successor: ends the Belegung and the Zähler's running contract", body: belegungBeendenInput, response: schemas.belegung },
  { method: "post", path: `${P}/zaehler/:zaehlerId/mieterwechsel`, access: "kunde, admin", summary: "Tenant change: ends the running Belegung and contract, starts a new Belegung with a new contract (standard conditions copied)", body: mieterwechselInput, response: schemas.mieterwechsel, status: 201 },
  { method: "post", path: `${P}/installation/melden`, access: "kunde, admin", summary: "\"D4D benachrichtigen\": stamps installationGemeldetAt. A kunde receives the KundeProjekt view", body: installationMeldenInput, response: z.union([schemas.projekt, schemas.kundeProjekt]) },
  { method: "get", path: `${P}/abrechnungen`, access: "kunde, admin", summary: "Annual invoices", response: list(schemas.abrechnung) },

  { method: "get", path: "/admin/kunden", access: "admin", summary: "All Kunden with account status", response: list(schemas.kundeListItem) },
  { method: "post", path: "/admin/kunden", access: "admin", summary: "Create a Kunde", body: kundeCreateInput, response: schemas.kunde, status: 201 },
  { method: "get", path: "/admin/kunden/:kundeId", access: "admin", summary: "One Kunde", response: schemas.kunde },
  { method: "patch", path: "/admin/kunden/:kundeId", access: "admin", summary: "Change a Kunde", body: kundeAdminUpdateInput, response: schemas.kunde },
  { method: "post", path: "/admin/kunden/:kundeId/einladen", access: "admin", summary: "Send a Supabase invitation to the Kunde's email (strict rate limit)", response: schemas.einladung },
  { method: "post", path: "/admin/kunden/:kundeId/projekte", access: "admin", summary: "New building for a Kunde. Name or street required, starts before Kundenportal, 409 projekt_doppelt for a second building at the same address", body: projektCreateInput, response: schemas.projekt, status: 201 },
  { method: "post", path: "/admin/projekte", access: "admin", summary: "New Kunde with their first building in one transaction (same rules as above, 409 conflict for a used email)", body: projektMitKundeCreateInput, response: schemas.projekt, status: 201 },
  { method: "get", path: "/admin/projekte", access: "admin", summary: "All buildings with Kunde, account status and Abrechnungsbereitschaft badge", paged: { item: schemas.projektSummary, page: pageOf("ProjektSummaryPage", schemas.projektSummary) } },
  { method: "delete", path: "/admin/projekte/:projektId", access: "admin", summary: "Delete a Projekt with its Wohnungen and Zähler (409 while Stromverträge exist)", status: 204 },
  { method: "get", path: "/admin/uebersicht", access: "admin", summary: "Every Projekt with its rows, for the admin overview", response: schemas.uebersicht },
  { method: "get", path: "/admin/abrechnung", access: "admin", summary: "Billing year of every Projekt with a contract in it, as in the sheet \"Unterlagen Projekt-Check\"", query: abrechnungUebersichtQuery, response: list(schemas.abrechnungUebersichtZeile) },
  { method: "get", path: "/admin/projekte/:projektId/abrechnung/:jahr", access: "admin", summary: "One Projekt's billing year with a position per Stromvertrag", response: schemas.abrechnungDetail },
  { method: "patch", path: "/admin/projekte/:projektId/abrechnung/:jahr", access: "admin", summary: "Status, notes and default Autarkie of the year (Autarkie 409 once the invoices are written)", body: abrechnungslaufInput, response: schemas.abrechnungDetail },
  { method: "put", path: "/admin/projekte/:projektId/abrechnung/:jahr/zaehler/:zaehlerId", access: "admin", summary: "Autarkie and number of Abschläge of one Zähler for the year; both null restores the defaults", body: abrechnungZaehlerInput, response: schemas.abrechnungDetail },
  { method: "post", path: "/admin/projekte/:projektId/abrechnung/:jahr/erstellen", access: "admin", summary: "Write one abrechnung row per position and set the year to erstellt (409 while a position has problems)", response: schemas.abrechnungDetail, status: 201 },
  { method: "post", path: "/admin/projekte/:projektId/zaehlerstaende", access: "admin", summary: "Save a reading; a second reading of the same Zähler and day replaces the first", body: zaehlerstandCreateInput, response: schemas.zaehlerstand, status: 201 },
  { method: "post", path: "/admin/projekte/:projektId/zaehlerstaende/import", access: "admin", summary: "Save readings from the CSV template, matched by D4D or old meter number within the Projekt (at most 1000 rows)", body: zaehlerstandImportInput, response: schemas.zaehlerstandImportErgebnis },
  { method: "delete", path: "/admin/projekte/:projektId/zaehlerstaende/:standId", access: "admin", summary: "Delete a reading", status: 204 },
  { method: "get", path: "/admin/projekte/:projektId/abrechnungsbereitschaft", access: "admin", summary: "Billing readiness checklist of a Projekt", response: schemas.abrechnungsbereitschaft },
  { method: "get", path: "/admin/projekte/:projektId/audit", access: "admin", summary: "Changes to a Projekt, its landlord's Kunde record and the landlord's sign-ins, newest first (the newest 200 when unpaginated)", paged: auditPaged },
  { method: "get", path: "/admin/audit", access: "admin", summary: "Every audit entry, newest first (the newest 200 when unpaginated), optionally by actor role", query: auditListQuery, paged: auditPaged },

  { method: "get", path: "/openapi.json", access: "public", summary: "This document" },
  { method: "get", path: "/docs", access: "public", summary: "Swagger UI for this document" },
];

const DEMO_ROUTES: RouteSpec[] = [
  { method: "get", path: "/demo/personas", access: "public", summary: "Seeded demo users (only with DEMO_LOGINS=true)", response: list(schemas.demoPersona) },
  { method: "post", path: "/demo/login", access: "public", summary: "Local token for a demo user (only with DEMO_LOGINS=true)", body: demoLoginInput, response: schemas.token },
];

export const API_PREFIX = "/api/v1";

function pathParams(path: string) {
  const names = [...path.matchAll(/:(\w+)/g)].map((m) => m[1]);
  return names.length ? z.object(Object.fromEntries(names.map((n) => [n, z.string().uuid()]))) : undefined;
}

const json = (schema: z.ZodTypeAny) => ({ "application/json": { schema } });

function successResponse(route: RouteSpec): Record<string, ResponseConfig> {
  const status = route.status ?? 200;
  if (status === 204) return { 204: { description: "Done, no body" } };
  if (route.paged) {
    const { item, page } = route.paged;
    return { 200: { description: "A plain array without `limit` and `cursor`, a page object with either", content: json(z.union([list(item), page])) } };
  }
  return { [status]: { description: "Success", ...(route.response ? { content: json(route.response) } : {}) } };
}

function register(registry: OpenAPIRegistry, route: RouteSpec) {
  const isPublic = route.access === "public";
  registry.registerPath({
    method: route.method,
    path: `${API_PREFIX}${route.path}`.replace(/:(\w+)/g, "{$1}"),
    summary: route.summary,
    description: `Access: ${route.access}`,
    security: isPublic ? [] : [{ bearerAuth: [] }],
    request: {
      params: pathParams(route.path),
      query: route.paged ? pageQuery.merge(route.query ?? z.object({})) : route.query,
      body: route.body ? { content: json(route.body), required: true } : undefined,
    },
    responses: {
      ...successResponse(route),
      default: { description: "Error, see docs/API.md Section 3", content: json(schemas.error) },
    },
  });
}

/** Built once at startup. Demo routes are listed only when they are mounted. */
export function buildOpenApiDocument(options: { demoLogins: boolean }) {
  const registry = new OpenAPIRegistry();
  registry.registerComponent("securitySchemes", "bearerAuth", { type: "http", scheme: "bearer", bearerFormat: "JWT" });
  for (const route of options.demoLogins ? [...ROUTES, ...DEMO_ROUTES] : ROUTES) register(registry, route);
  registry.registerPath({
    method: "get",
    path: "/health",
    summary: "Liveness check",
    description: "Access: public. Outside the API prefix.",
    security: [],
    responses: { 200: { description: "Up", content: json(schemas.health) } },
  });

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: "3.1.0",
    info: {
      title: "D4D Portal API",
      version: "1",
      description: "Every path also answers under the unversioned `/api` prefix, which is deprecated (docs/API.md). Errors: `{ error, issues? }`.",
    },
  });
}
