import {
  abrechnungsbereitschaftSchema,
  isPortalUnlocked,
  type AnmeldeStatus,
  projektProgress,
  stepState,
  toKundeView,
  VERTRAGSSTATUS,
  ZAEHLER_ARTEN,
  type AuditEntry,
  type Netzdaten,
  type AuditPage,
  type Belegung,
  type BelegungInput,
  type BereitschaftSummary,
  type ChatMessage,
  type Installation,
  type InstallationStatus,
  type InstallationTodoKey,
  type StandardKonditionen,
  type Stromvertrag,
  type StromvertragInput,
  type ZaehlerAdminInput,
  type ZaehlerDaten,
  type KontoStatus,
  type LastChange,
  type KundeOption,
  type KundeProjekt,
  type Mieter,
  type NeuerKunde,
  type Projekt,
  type ProjektListItem,
  type SectionKey,
  type SessionUser,
  type StromvertragStatus,
  type WeitererZaehler,
  type ZaehlerArt,
} from "@d4d/shared";
import { cookieAttributes, SESSION_COOKIE, type Session } from "@/lib/session";
import { ABRECHNUNG_MESSAGES, ApiError, ONBOARDING_MESSAGES, PROJEKT_ANLEGEN_MESSAGES, PROJEKT_IN_USE_MESSAGE } from "./errors";
import type { Api, LoginResult } from "./index";
import { HTTP_DEMO_ACCOUNTS } from "./http-demo-accounts";
import * as supabaseAuth from "./supabase-auth";

/**
 * The Api contract against the Express API (apps/api). Pages stay unchanged: this file maps the API's resources
 * (Kunde, Projekt, Wohnung, Zähler, Stromvertrag) to the UI's section model and back.
 * Sign-in goes through Supabase when NEXT_PUBLIC_SUPABASE_URL is set, otherwise through the API's local demo logins.
 */

const BASE = `${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}/api`;
const TOKEN_COOKIE = "d4d_access_token";

/* ---------------- API response shapes ---------------- */

/** Name, email, Vertragsstatus and Zähler art may be missing after the sheet import (decided 2026-11-18). */
interface ApiKunde {
  id: string;
  vorname: string | null;
  nachname: string | null;
  firma: string | null;
  email: string | null;
  telefon: string | null;
  rechnungsStrasse: string | null;
  rechnungsHausnummer: string | null;
  rechnungsPlz: string | null;
  rechnungsOrt: string | null;
  umsatzsteuerpflichtig: boolean | null;
  ustId: string | null;
}

interface ApiProjekt {
  id: string;
  kundeId: string;
  projektname: string | null;
  objektStrasse: string | null;
  objektHausnummer: string | null;
  objektPlz: string | null;
  objektOrt: string | null;
  /** Admins only. A kunde gets `schritt` and `portalFreigeschaltet` instead (threat model O4). */
  vertragsstatus?: Projekt["vertragsstatus"] | null;
  schritt?: number | null;
  portalFreigeschaltet?: boolean;
  grundgebuehrDefault: number | null;
  pvArbeitspreisDefault: number | null;
  reststrompreisDefault: number | null;
  pvAnteilPrognose: number | null;
  startdatum: string | null;
  kundeNotiz: string | null;
  installationTermin: string | null;
  installationTodos: InstallationTodoKey[];
  installationGemeldetAt: string | null;
  installationStatus: InstallationStatus | null;
  installationSendungsnummer: string | null;
  /** Admins only. */
  netzbetreiber?: string | null;
  messstellenbetreiber?: Netzdaten["messstellenbetreiber"];
  reststromAnbieter?: string | null;
  reststromTarif?: string | null;
  unterschriftAuftrag?: boolean | null;
  updatedAt: string;
}

interface ApiWohnung {
  id: string;
  projektId: string;
  bezeichnung: string;
}

/** A `zaehler` row carries exactly the fields of ZaehlerDaten (plus timestamps). */
type ApiZaehler = ZaehlerDaten;

/** A `stromvertrag` row: one contract per Zähler at a time, with a tenant (Belegung) or with the owner. Prices in EUR. */
type ApiVertragRow = Stromvertrag;

interface ApiMieterDaten {
  vorname: string | null;
  nachname: string | null;
  rechnungsadresse: string | null;
}

/** GET /projekte/:id/stromvertraege adds the Zähler's label and Wohnung and the tenant (null for an owner contract). */
interface ApiVertrag extends ApiVertragRow {
  zaehlerBezeichnung: string;
  wohnungId: string | null;
  mieter: ApiMieterDaten | null;
}

interface ApiBelegung extends ApiMieterDaten {
  id: string;
  zaehlerId: string;
  email: string | null;
  von: string | null;
  bis: string | null;
  anonymisiertAt: string | null;
}

type ApiProjektListRow = ApiProjekt & {
  kundeName: string | null;
  kundeEmail: string | null;
  konto: KontoStatus;
  zuletztGeaendert: LastChange | null;
  bereitschaft: BereitschaftSummary;
};

/** GET /admin/uebersicht: every row the admin overview needs, for all Projekte in one response. */
interface ApiUebersicht {
  projekte: ApiProjektListRow[];
  kunden: ApiKunde[];
  wohnungen: ApiWohnung[];
  zaehler: ApiZaehler[];
  stromvertraege: ApiVertragRow[];
  belegungen: ApiBelegung[];
}

interface ApiMe {
  userId: string;
  email: string | null;
  role: Session["role"];
  mfa: boolean;
  kunde: ApiKunde | null;
}

/* ---------------- transport ---------------- */

function readCookie(name: string): string | undefined {
  return document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

function writeCookie(name: string, value: string | null) {
  document.cookie = value ? `${name}=${encodeURIComponent(value)}${cookieAttributes()}` : `${name}=${cookieAttributes(0)}`;
}

const MESSAGES: Record<number, [ApiError["code"], string]> = {
  401: ["unauthorized", "Bitte melden Sie sich an."],
  403: ["forbidden", "Kein Zugriff."],
  404: ["notfound", "Nicht gefunden."],
  409: ["validation", "Das ist so nicht möglich. Bitte prüfen Sie Ihre Eingaben."],
  429: ["validation", "Zu viele Versuche. Bitte warten Sie einen Moment."],
};

/** API error codes with their own German message, whatever the status. */
const CODE_MESSAGES: Record<string, string> = {
  unbekannt: "Für diese E-Mail-Adresse ist kein Zugang hinterlegt. Bitte wenden Sie sich an Dach für Dach.",
  code_fehlgeschlagen: "Der Code konnte nicht gesendet werden. Bitte versuchen Sie es erneut.",
  anmeldung_nicht_konfiguriert: "Die Anmeldung ist auf diesem Server noch nicht eingerichtet. Bitte wenden Sie sich an Dach für Dach.",
  konto_existiert: "Für diese E-Mail-Adresse gibt es bereits ein Konto. Bitte weisen Sie den Vermieter auf „Passwort vergessen?“ auf der Anmeldeseite hin.",
  keine_email: "Für diesen Vermieter ist keine E-Mail-Adresse hinterlegt. Bitte ergänzen Sie sie in den Basisdaten.",
  mail_limit: "Der E-Mail-Versand ist gerade ausgelastet. Bitte versuchen Sie es in einigen Minuten erneut.",
  einladung_nicht_konfiguriert: "Einladungen sind auf diesem Server noch nicht eingerichtet. Bitte wenden Sie sich an die Technik.",
  einladung_fehlgeschlagen: "Die Einladung konnte nicht versendet werden. Bitte versuchen Sie es erneut.",
  passwort_nicht_konfiguriert: "Das Ändern des Passworts ist auf diesem Server noch nicht eingerichtet. Bitte wenden Sie sich an Dach für Dach.",
  fehlermeldung_nicht_konfiguriert: "Fehlermeldungen sind auf diesem Server noch nicht eingerichtet. Bitte schreiben Sie Dach für Dach eine E-Mail.",
  fehlermeldung_fehlgeschlagen: "Die Fehlermeldung konnte nicht gesendet werden. Bitte versuchen Sie es erneut.",
  passwort_fehlgeschlagen: "Das Passwort konnte nicht geändert werden. Bitte versuchen Sie es erneut.",
  preise_gesperrt: ONBOARDING_MESSAGES.preiseGesperrt,
  vertrag_unterschrieben: ONBOARDING_MESSAGES.vertragUnterschrieben,
  kein_mieter: ONBOARDING_MESSAGES.keinMieter,
  bereits_beendet: ONBOARDING_MESSAGES.bereitsBeendet,
  anonymisiert: ONBOARDING_MESSAGES.anonymisiert,
  abrechnung_erstellt: ABRECHNUNG_MESSAGES.erstellt,
  abrechnung_nicht_erstellt: ABRECHNUNG_MESSAGES.nichtErstellt,
  abrechnung_nicht_bereit: ABRECHNUNG_MESSAGES.nichtBereit,
};

/** Database rules behind a 400 `invalid` that a person can fix in the form. */
const CONSTRAINT_MESSAGES: Record<string, string> = {
  belegung_period: ONBOARDING_MESSAGES.zeitraum,
  stromvertrag_period: ONBOARDING_MESSAGES.zeitraum,
  belegung_no_overlap: ONBOARDING_MESSAGES.ueberschneidung,
  stromvertrag_no_overlap: ONBOARDING_MESSAGES.ueberschneidung,
};

async function currentToken(): Promise<string | undefined> {
  if (supabaseAuth.supabase) return supabaseAuth.supabaseAccessToken();
  const cookie = readCookie(TOKEN_COOKIE);
  return cookie ? decodeURIComponent(cookie) : undefined;
}

async function request<T>(method: string, path: string, body?: unknown, explicitToken?: string): Promise<T> {
  const token = explicitToken ?? (await currentToken());
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { error?: string; constraint?: string; issues?: { path: string; message: string }[] };
  if (res.ok) return data as T;
  const constraintMessage = data.constraint ? CONSTRAINT_MESSAGES[data.constraint] : undefined;
  if (constraintMessage) throw new ApiError("validation", constraintMessage, undefined, res.status);
  if (res.status === 400) {
    const issues = data.issues?.map((i) => ({ path: i.path.split("."), message: i.message }));
    throw new ApiError("validation", issues?.[0]?.message ?? "Bitte prüfen Sie Ihre Eingaben.", issues);
  }
  const known = data.error ? CODE_MESSAGES[data.error] : undefined;
  if (known) throw new ApiError("validation", known);
  const [code, message] = MESSAGES[res.status] ?? (["validation", "Unbekannter Fehler. Bitte versuchen Sie es erneut."] as const);
  throw new ApiError(code, message, undefined, res.status);
}

const get = <T>(path: string) => request<T>("GET", path);
const patch = <T>(path: string, body: unknown) => request<T>("PATCH", path, body);
const post = <T>(path: string, body: unknown) => request<T>("POST", path, body);
const put = <T>(path: string, body: unknown) => request<T>("PUT", path, body);

/* ---------------- mapping: API to UI ---------------- */

type ApiArt = NonNullable<ApiZaehler["art"]>;

const ART_TO_LABEL: Record<Exclude<ApiArt, "unterzaehler">, ZaehlerArt> = {
  allgemeinstrom: "Allgemeinstrom",
  waermepumpe: "Wärmepumpe",
  pv_erzeugung: "PV-Erzeugung",
  summenzaehler: "Summenzähler",
};
const LABEL_TO_ART = Object.fromEntries(Object.entries(ART_TO_LABEL).map(([k, v]) => [v, k])) as Record<ZaehlerArt, ApiArt>;

/**
 * Building meters with a known art. Showing and saving use the same rule: a meter whose art is still missing stays out
 * of the form, so saving the form can never delete it.
 */
const isBuildingMeter = (z: ApiZaehler): z is ApiZaehler & { art: keyof typeof ART_TO_LABEL } => z.art !== null && z.art !== "unterzaehler";

/** The UI shows ct/kWh, the API stores EUR/kWh. */
const toCent = (eur: number | null) => (eur === null ? null : Math.round(eur * 100_000) / 1000);
const toEuro = (ct: number | null) => (ct === null ? null : Math.round(ct * 1000) / 100_000);

const text = (v: string | null) => v ?? "";
const nullIfEmpty = (v: string) => (v.trim() === "" ? null : v);

interface ProjektParts {
  projekt: ApiProjekt;
  kunde: ApiKunde;
  wohnungen: ApiWohnung[];
  zaehler: ApiZaehler[];
  vertraege: ApiVertrag[];
}

async function loadParts(id: string, admin: boolean): Promise<ProjektParts> {
  const projekt = await get<ApiProjekt>(`/projekte/${id}`);
  const [kunde, wohnungen, zaehler, vertraege] = await Promise.all([
    admin ? get<ApiKunde>(`/admin/kunden/${projekt.kundeId}`) : get<ApiKunde>("/kunde"),
    get<ApiWohnung[]>(`/projekte/${id}/wohnungen`),
    get<ApiZaehler[]>(`/projekte/${id}/zaehler`),
    get<ApiVertrag[]>(`/projekte/${id}/stromvertraege`),
  ]);
  return { projekt, kunde, wohnungen, zaehler, vertraege };
}

/** Running contracts with a tenant. Ended contracts are history, owner contracts have no Mieter. */
const runningMieterVertraege = (vertraege: ApiVertrag[]) =>
  vertraege.filter((v): v is ApiVertrag & { mieter: ApiMieterDaten } => v.bis === null && v.mieter !== null);

/** One Mieter per Zähler with a running tenant contract. */
function toMieter({ wohnungen, zaehler, vertraege }: ProjektParts): Mieter[] {
  return runningMieterVertraege(vertraege).map((v) => {
    const meter = zaehler.find((z) => z.id === v.zaehlerId);
    return {
      id: v.id,
      vorname: text(v.mieter.vorname),
      name: text(v.mieter.nachname),
      wohnung: wohnungen.find((w) => w.id === v.wohnungId)?.bezeichnung ?? v.zaehlerBezeichnung,
      rechnungsadresse: text(v.mieter.rechnungsadresse),
      zaehler: {
        zaehlertyp: meter?.art === "unterzaehler" ? "Unterzähler" : "Zähler",
        nummerAlt: text(meter?.zaehlernummerAlt ?? null),
        nummerNeu: text(meter?.zaehlernummerD4d ?? null),
        einbaudatum: text(meter?.einbaudatum ?? null),
      },
    };
  });
}

function toWeitereZaehler(zaehler: ApiZaehler[]): WeitererZaehler[] {
  return zaehler
    .filter(isBuildingMeter)
    .map((z) => ({ id: z.id, art: ART_TO_LABEL[z.art], nummer: text(z.zaehlernummerD4d ?? z.zaehlernummerAlt), einbaudatum: text(z.einbaudatum) }));
}

/** The admin row has the status; a kunde row only the journey step, which the Dashboard stepper shows. */
function statusOf(p: ApiProjekt): Projekt["vertragsstatus"] {
  if (p.vertragsstatus !== undefined) return p.vertragsstatus;
  return p.schritt ? (VERTRAGSSTATUS[p.schritt - 1] ?? null) : null;
}

function toProjekt(parts: ProjektParts): Projekt {
  const { projekt: p, kunde: k } = parts;
  return {
    id: p.id,
    ownerUserId: p.kundeId,
    vertragsstatus: statusOf(p),
    basisdaten: {
      objektadresse: { strasse: text(p.objektStrasse), hausnummer: text(p.objektHausnummer), plz: text(p.objektPlz), ort: text(p.objektOrt) },
      kontakt: { vorname: text(k.vorname), nachname: text(k.nachname), email: text(k.email), telefon: text(k.telefon) },
      rechnungsadresse: {
        strasse: text(k.rechnungsStrasse),
        hausnummer: text(k.rechnungsHausnummer),
        plz: text(k.rechnungsPlz),
        ort: text(k.rechnungsOrt),
      },
    },
    mieter: toMieter(parts),
    weitereZaehler: toWeitereZaehler(parts.zaehler),
    preise: {
      arbeitspreisPv: toCent(p.pvArbeitspreisDefault),
      arbeitspreisReststrom: toCent(p.reststrompreisDefault),
      grundgebuehr: p.grundgebuehrDefault,
      startdatum: text(p.startdatum),
    },
    steuer: { umsatzsteuerpflichtig: k.umsatzsteuerpflichtig, ustId: text(k.ustId), reststromtarif: null },
    bemerkung: { kundeNotiz: text(p.kundeNotiz), interneNotiz: "" },
    updatedAt: p.updatedAt,
  };
}

/** The unlock flag comes from the API, never from the derived step. */
async function loadKundeProjekt(id: string) {
  const parts = await loadParts(id, false);
  return { ...toKundeView(toProjekt(parts)), portalFreigeschaltet: parts.projekt.portalFreigeschaltet === true };
}

function toKundeOption(k: ApiKunde): KundeOption {
  return { id: k.id, name: k.firma ?? ([k.vorname, k.nachname].filter(Boolean).join(" ") || "Ohne Namen"), email: k.email };
}

const objektLabel = (p: ApiProjekt) => {
  const strasse = [p.objektStrasse, p.objektHausnummer].filter(Boolean).join(" ");
  const ort = p.objektOrt ? [p.objektPlz, p.objektOrt].filter(Boolean).join(" ") : "";
  return [strasse, ort].filter(Boolean).join(", ") || (p.projektname ?? "Projekt");
};

/* ---------------- mapping: UI sections to API calls ---------------- */

type Saver = (parts: ProjektParts, data: never, admin: boolean) => Promise<void>;

async function saveKunde(parts: ProjektParts, body: Record<string, unknown>, admin: boolean) {
  if (admin) await patch(`/admin/kunden/${parts.kunde.id}`, body);
  else await patch("/kunde", body);
}

async function saveBasisdaten(parts: ProjektParts, d: Projekt["basisdaten"], admin: boolean) {
  const emailChanged = d.kontakt.email.trim().toLowerCase() !== text(parts.kunde.email).toLowerCase();
  if (emailChanged && !admin) {
    throw new ApiError("validation", "Die E-Mail-Adresse ändert D4D für Sie.", [
      { path: ["kontakt", "email"], message: "Bitte wenden Sie sich an D4D, um die E-Mail-Adresse zu ändern." },
    ]);
  }
  await patch(`/projekte/${parts.projekt.id}`, {
    objektStrasse: d.objektadresse.strasse,
    objektHausnummer: d.objektadresse.hausnummer,
    objektPlz: nullIfEmpty(d.objektadresse.plz),
    objektOrt: d.objektadresse.ort,
  });
  await saveKunde(
    parts,
    {
      vorname: d.kontakt.vorname,
      nachname: d.kontakt.nachname,
      telefon: d.kontakt.telefon,
      rechnungsStrasse: d.rechnungsadresse.strasse,
      rechnungsHausnummer: d.rechnungsadresse.hausnummer,
      rechnungsPlz: nullIfEmpty(d.rechnungsadresse.plz),
      rechnungsOrt: d.rechnungsadresse.ort,
      ...(emailChanged ? { email: d.kontakt.email } : {}),
    },
    admin,
  );
}

/** Bug #15: only D4D sets the D4D Zählernummer, so a landlord may not change it; their number goes in as the old one. */
const D4D_NUMMER_FIXED = "Die neue Zählernummer vergibt Dach für Dach.";

function assertD4dNummerUnchanged(d: { mieter: Mieter[] }, zaehler: ApiZaehler[], vertraege: ApiVertrag[]) {
  const issues = d.mieter.flatMap((m, i) => {
    const zaehlerId = vertraege.find((v) => v.id === m.id)?.zaehlerId;
    const current = zaehler.find((z) => z.id === zaehlerId);
    return m.zaehler.nummerNeu === text(current?.zaehlernummerD4d ?? null) ? [] : [{ path: ["mieter", String(i), "zaehler", "nummerNeu"], message: D4D_NUMMER_FIXED }];
  });
  if (issues.length > 0) throw new ApiError("validation", D4D_NUMMER_FIXED, issues);
}

function sameTenant(m: Mieter, v: ApiVertrag & { mieter: ApiMieterDaten }, label: string): boolean {
  return m.vorname === text(v.mieter.vorname) && m.name === text(v.mieter.nachname) && m.rechnungsadresse === text(v.mieter.rechnungsadresse) && m.wohnung === label;
}

/**
 * Tenants now live on the Belegung of a Zähler (decided 2026-12-03) and are added and changed through `api.belegungen`.
 * This older section form only saves the meter fields of the running tenants; adding, removing or renaming a tenant is refused.
 */
async function saveMieter(parts: ProjektParts, d: { mieter: Mieter[] }, admin: boolean) {
  const pid = parts.projekt.id;
  if (!admin) assertD4dNummerUnchanged(d, parts.zaehler, parts.vertraege);
  const current = toMieter(parts);
  const running = new Map(runningMieterVertraege(parts.vertraege).map((v) => [v.id, v]));
  const tenantsChanged =
    d.mieter.length !== running.size ||
    d.mieter.some((m) => {
      const v = running.get(m.id);
      return !v || !sameTenant(m, v, current.find((c) => c.id === m.id)?.wohnung ?? "");
    });
  if (tenantsChanged) throw notAvailable("Das Ändern von Mietern");

  for (const m of d.mieter) {
    const zaehlerId = running.get(m.id)?.zaehlerId;
    await patch(`/projekte/${pid}/zaehler/${zaehlerId}`, {
      zaehlernummerAlt: m.zaehler.nummerAlt,
      ...(admin ? { zaehlernummerD4d: m.zaehler.nummerNeu } : {}),
      einbaudatum: nullIfEmpty(m.zaehler.einbaudatum),
    });
  }
}

/** The form shows one number: the D4D one when set, else the old one. A landlord's number is saved as the old one. */
function numberFieldOf(current: ApiZaehler | undefined, admin: boolean): "zaehlernummerD4d" | "zaehlernummerAlt" {
  if (current?.zaehlernummerD4d) return "zaehlernummerD4d";
  if (!admin) return "zaehlernummerAlt";
  return current?.zaehlernummerAlt ? "zaehlernummerAlt" : "zaehlernummerD4d";
}

async function saveWeitereZaehler(parts: ProjektParts, d: { zaehler: WeitererZaehler[] }, admin: boolean) {
  const pid = parts.projekt.id;
  const existing = new Map(parts.zaehler.filter(isBuildingMeter).map((z) => [z.id, z]));
  const fixed = d.zaehler.flatMap((z, i) => {
    const current = existing.get(z.id);
    return !admin && current?.zaehlernummerD4d && z.nummer !== current.zaehlernummerD4d ? [{ path: ["zaehler", String(i), "nummer"], message: D4D_NUMMER_FIXED }] : [];
  });
  if (fixed.length > 0) throw new ApiError("validation", D4D_NUMMER_FIXED, fixed);

  for (const z of d.zaehler) {
    const fields = { art: LABEL_TO_ART[z.art], einbaudatum: nullIfEmpty(z.einbaudatum) };
    const neu = { bezeichnung: z.art, mieterstrom: z.art !== "PV-Erzeugung" && z.art !== "Summenzähler" };
    const current = existing.get(z.id);
    const numberField = numberFieldOf(current, admin);
    // A landlord cannot send the D4D number at all, not even unchanged.
    const number = numberField === "zaehlernummerD4d" && !admin ? {} : { [numberField]: z.nummer };
    if (current) {
      existing.delete(z.id);
      await patch(`/projekte/${pid}/zaehler/${z.id}`, { ...fields, ...number });
    } else {
      await post(`/projekte/${pid}/zaehler`, { ...neu, ...fields, ...number });
    }
  }
  for (const removed of existing.values()) await request("DELETE", `/projekte/${pid}/zaehler/${removed.id}`);
}

async function savePreise(parts: ProjektParts, d: Projekt["preise"]) {
  await patch(`/projekte/${parts.projekt.id}`, {
    pvArbeitspreisDefault: toEuro(d.arbeitspreisPv),
    reststrompreisDefault: toEuro(d.arbeitspreisReststrom),
    grundgebuehrDefault: d.grundgebuehr,
    startdatum: nullIfEmpty(d.startdatum),
  });
}

/** The Reststromtarif file is not sent: uploads come in a later iteration. */
async function saveSteuer(parts: ProjektParts, d: Projekt["steuer"], admin: boolean) {
  await saveKunde(parts, { umsatzsteuerpflichtig: d.umsatzsteuerpflichtig, ustId: d.ustId }, admin);
}

/** The internal note is not part of the database schema, so only the landlord's note is saved. */
async function saveBemerkung(parts: ProjektParts, d: { kundeNotiz: string; interneNotiz?: string }) {
  await patch(`/projekte/${parts.projekt.id}`, { kundeNotiz: d.kundeNotiz });
}

const SAVERS: Record<SectionKey, Saver> = {
  basisdaten: saveBasisdaten as Saver,
  mieter: saveMieter as Saver,
  weitereZaehler: saveWeitereZaehler as Saver,
  preise: savePreise as Saver,
  steuer: saveSteuer as Saver,
  bemerkung: saveBemerkung as Saver,
};

/* ---------------- session ---------------- */

function currentSession(): Session | null {
  const raw = readCookie(SESSION_COOKIE);
  if (!raw) return null;
  try {
    return JSON.parse(decodeURIComponent(raw)) as Session;
  } catch {
    return null;
  }
}

const isAdmin = () => currentSession()?.role === "admin";

function displayName(me: ApiMe): string {
  if (!me.kunde) return "D4D Admin";
  const person = [me.kunde.vorname, me.kunde.nachname].filter(Boolean).join(" ");
  return me.kunde.firma ?? (person || me.email || "Vermieter");
}

/** The API names the field aktuellesPasswort; the Konto form shows that message under its "current" field. */
function withCurrentPasswordPath(err: unknown): unknown {
  if (!(err instanceof ApiError) || err.issues?.[0]?.path[0] !== "aktuellesPasswort") return err;
  return new ApiError(err.code, err.message, [{ path: ["current"], message: err.message }]);
}

const notAvailable = (what: string) => new ApiError("forbidden", `${what} ist noch nicht verfügbar.`);

function storeSession(me: ApiMe, fallbackEmail: string): SessionUser {
  const email = me.email ?? fallbackEmail;
  const name = displayName(me);
  writeCookie(SESSION_COOKIE, JSON.stringify({ uid: me.userId, email, name, role: me.role, mfa: me.mfa } satisfies Session));
  return { id: me.userId, email, name, role: me.role, mfaEnabled: me.mfa };
}

/** /me answers 403 both for a login without profile and for an admin without 2FA; the error code tells them apart. */
async function fetchMe(): Promise<ApiMe | "mfa_required" | "no_profile"> {
  const res = await fetch(`${BASE}/me`, { headers: { authorization: `Bearer ${await currentToken()}` } });
  if (res.ok) return (await res.json()) as ApiMe;
  const { error } = (await res.json().catch(() => ({}))) as { error?: string };
  if (res.status === 403) return error === "mfa_required" ? "mfa_required" : "no_profile";
  throw new ApiError("unauthorized", "Anmeldung fehlgeschlagen. Bitte versuchen Sie es erneut.");
}

async function requireMe(): Promise<ApiMe> {
  const me = await fetchMe();
  if (typeof me === "string") throw new ApiError("forbidden", "Kein Zugriff.");
  return me;
}

/** First sign-in of a landlord: the API links the login to the Kunde with the same verified email. */
async function linkAccount(): Promise<ApiMe> {
  try {
    await post("/konto/verknuepfen", {});
  } catch (err) {
    await supabaseAuth.signOut();
    if (err instanceof ApiError && err.code === "notfound") {
      throw new ApiError("forbidden", "Für diese E-Mail-Adresse ist kein Kundenkonto hinterlegt. Bitte wenden Sie sich an Dach für Dach.");
    }
    if (err instanceof ApiError && err.code === "forbidden") throw new ApiError("forbidden", "Bitte bestätigen Sie zuerst Ihre E-Mail-Adresse.");
    throw err;
  }
  return requireMe();
}

/** Writes the sign-in to the admin change log. The API keeps one entry per session; a failure must never block the sign-in. */
function recordSignIn(token?: string) {
  void request("POST", "/konto/anmeldung", undefined, token).catch(() => undefined);
}

async function supabaseLogin(email: string, password: string): Promise<LoginResult> {
  return establishSession(await supabaseAuth.signInWithPassword(email, password));
}

/** After a verified password: routing cookie, account linking, 2FA step. A failed step leaves neither a Supabase session nor a routing cookie behind. */
async function establishSession(user: { userId: string; email: string }): Promise<LoginResult> {
  try {
    return await afterPassword(user);
  } catch (err) {
    await supabaseAuth.signOut();
    writeCookie(SESSION_COOKIE, null);
    throw err;
  }
}

async function afterPassword(user: { userId: string; email: string }): Promise<LoginResult> {
  const me = await fetchMe();
  if (me === "mfa_required") {
    // Only admins get mfa_required. The cookie lets the middleware route them to the 2FA step; the API stays closed until then.
    writeCookie(SESSION_COOKIE, JSON.stringify({ uid: user.userId, email: user.email, name: "D4D Admin", role: "admin", mfa: false } satisfies Session));
    return { status: (await supabaseAuth.hasVerifiedTotp()) ? "totp_required" : "totp_enrollment_required" };
  }
  const signedIn = storeSession(me === "no_profile" ? await linkAccount() : me, user.email);
  recordSignIn();
  return { status: "ok", user: signedIn };
}

async function demoLogin(email: string): Promise<LoginResult> {
  const account = HTTP_DEMO_ACCOUNTS.find((a) => a.email === email.trim().toLowerCase());
  if (!account) throw new ApiError("invalid_credentials", "Lokal funktionieren nur die Demo-Zugänge.");
  const { accessToken } = await post<{ accessToken: string }>("/demo/login", { persona: account.persona });
  const me = await request<ApiMe>("GET", "/me", undefined, accessToken);
  writeCookie(TOKEN_COOKIE, accessToken);
  const signedIn = storeSession(me, email);
  recordSignIn(accessToken);
  return { status: "ok", user: signedIn };
}

async function completeSecondFactor(code: string, during: "sign-in" | "enrollment"): Promise<SessionUser> {
  if (!supabaseAuth.supabase) throw notAvailable("Die Zwei-Faktor-Prüfung");
  await supabaseAuth.verifyTotp(code, during);
  const signedIn = storeSession(await requireMe(), currentSession()?.email ?? "");
  recordSignIn();
  return signedIn;
}

function requireSupabase(what: string) {
  if (!supabaseAuth.supabase) throw notAvailable(what);
}

/** Another person may still be signed in on this browser; the link's session replaces theirs. */
function clearLocalSession() {
  writeCookie(TOKEN_COOKIE, null);
  writeCookie(SESSION_COOKIE, null);
}

function groupBy<T>(rows: T[], keyOf: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) groups.set(keyOf(row), [...(groups.get(keyOf(row)) ?? []), row]);
  return groups;
}

/** Builds each Projekt from the bulk response, so progress and Mieter count use the same mapping as the detail page. */
function toProjektListe(u: ApiUebersicht): ProjektListItem[] {
  const kunden = new Map(u.kunden.map((k) => [k.id, k]));
  const wohnungen = groupBy(u.wohnungen, (w) => w.projektId);
  const zaehler = groupBy(u.zaehler, (z) => z.projektId);
  const zaehlerById = new Map(u.zaehler.map((z) => [z.id, z]));
  const belegungen = new Map(u.belegungen.map((b) => [b.id, b]));
  const withDetails = (v: ApiVertragRow): ApiVertrag => {
    const meter = zaehlerById.get(v.zaehlerId);
    return { ...v, zaehlerBezeichnung: meter?.bezeichnung ?? "", wohnungId: meter?.wohnungId ?? null, mieter: v.belegungId ? (belegungen.get(v.belegungId) ?? null) : null };
  };
  const vertraege = groupBy(u.stromvertraege.map(withDetails), (v) => zaehlerById.get(v.zaehlerId)?.projektId ?? "");
  return u.projekte.flatMap((r) => {
    const kunde = kunden.get(r.kundeId);
    // The five queries are not one snapshot: a Projekt created in between is skipped until the next load.
    if (!kunde) return [];
    const p = toProjekt({ projekt: r, kunde, wohnungen: wohnungen.get(r.id) ?? [], zaehler: zaehler.get(r.id) ?? [], vertraege: vertraege.get(r.id) ?? [] });
    return [{
      id: r.id,
      objekt: objektLabel(r),
      vermieterName: text(r.kundeName),
      vermieterEmail: text(r.kundeEmail),
      vertragsstatus: statusOf(r),
      progress: projektProgress(p),
      onboarding: stepState({
        basisdaten: p.basisdaten,
        steuer: p.steuer,
        zaehler: zaehler.get(r.id) ?? [],
        vertraege: vertraege.get(r.id) ?? [],
        installationStatus: r.installationStatus ?? null,
        portalFreigeschaltet: isPortalUnlocked(p.vertragsstatus),
      }),
      konto: r.konto,
      mieterCount: p.mieter.length,
      bereitschaft: r.bereitschaft,
      updatedAt: r.updatedAt,
      zuletztGeaendert: r.zuletztGeaendert,
    }];
  });
}

async function loadFull(id: string): Promise<Projekt> {
  return toProjekt(await loadParts(id, isAdmin()));
}

/* ---------------- onboarding: API rows to the shared types and back ---------------- */

/** The rows carry timestamps too; the UI types do not. */
const toZaehlerDaten = (z: ApiZaehler): ZaehlerDaten => ({
  id: z.id,
  projektId: z.projektId,
  bezeichnung: z.bezeichnung,
  bauart: z.bauart,
  zaehlernummerAlt: z.zaehlernummerAlt,
  zaehlernummerD4d: z.zaehlernummerD4d,
  mieterstrom: z.mieterstrom,
  art: z.art,
  wohnungId: z.wohnungId,
  einbaudatum: z.einbaudatum,
  lageZaehlerschrank: z.lageZaehlerschrank,
  melo: z.melo,
  malo: z.malo,
});

const toBelegung = (b: ApiBelegung): Belegung => ({
  id: b.id,
  zaehlerId: b.zaehlerId,
  vorname: b.vorname,
  nachname: b.nachname,
  email: b.email,
  rechnungsadresse: b.rechnungsadresse,
  von: b.von,
  bis: b.bis,
  anonymisiert: b.anonymisiertAt !== null,
});

const toStromvertrag = (v: ApiVertragRow): Stromvertrag => ({
  id: v.id,
  zaehlerId: v.zaehlerId,
  belegungId: v.belegungId,
  status: v.status,
  von: v.von,
  bis: v.bis,
  pvArbeitspreis: v.pvArbeitspreis,
  reststrompreis: v.reststrompreis,
  grundgebuehr: v.grundgebuehr,
  verbrauchGeschaetztKwh: v.verbrauchGeschaetztKwh,
  monatlicherAbschlag: v.monatlicherAbschlag,
  abschlagManuell: v.abschlagManuell,
  preiseAbweichend: v.preiseAbweichend,
});

const toKonditionen = (p: ApiProjekt): StandardKonditionen => ({
  pvArbeitspreis: p.pvArbeitspreisDefault,
  reststrompreis: p.reststrompreisDefault,
  grundgebuehr: p.grundgebuehrDefault,
  pvAnteilPrognose: p.pvAnteilPrognose,
});

const toInstallation = (p: ApiProjekt): Installation => ({
  termin: p.installationTermin,
  todos: p.installationTodos,
  gemeldetAt: p.installationGemeldetAt,
  status: p.installationStatus,
  sendungsnummer: p.installationSendungsnummer,
});

const toNetzdaten = (p: ApiProjekt): Netzdaten => ({
  netzbetreiber: p.netzbetreiber ?? null,
  messstellenbetreiber: p.messstellenbetreiber ?? null,
  startdatum: p.startdatum,
  reststromAnbieter: p.reststromAnbieter ?? null,
  reststromTarif: p.reststromTarif ?? null,
  unterschriftAuftrag: p.unterschriftAuftrag === true,
});

/** The forms send "" for an unset date; the API wants null. Empty text fields it clears itself. */
function withDates<T extends Record<string, unknown>>(input: T, keys: (keyof T)[]): Record<string, unknown> {
  const body: Record<string, unknown> = { ...input };
  for (const key of keys) if (body[key as string] === "") body[key as string] = null;
  return body;
}

const zaehlerBody = (input: Partial<ZaehlerAdminInput>) => withDates(input, ["einbaudatum"]);
const vertragBody = (input: Partial<StromvertragInput>) => withDates(input, ["von", "bis"]);

const neuerKundeBody = (k: NeuerKunde) => ({
  vorname: k.vorname,
  nachname: k.nachname,
  email: k.email,
  firma: nullIfEmpty(k.firma),
  telefon: nullIfEmpty(k.telefon),
});

const FORM_FELD: Record<string, string> = { objektStrasse: "strasse", objektHausnummer: "hausnummer", objektPlz: "plz", objektOrt: "ort" };

/** Field path of the form for an API issue path: the old route sends Projekt fields bare, the new one under `kunde.` or `projekt.`. */
function formPfad(path: (string | number)[]): (string | number)[] {
  const [first, ...rest] = path;
  if (first === "kunde") return path;
  const feld = first === "projekt" ? rest : path;
  return ["projekt", ...feld.map((p) => FORM_FELD[p] ?? p)];
}

/**
 * A 409 here is one rule per route: a second building at the same address for an existing landlord,
 * or a used email for a new one (a new landlord has no buildings yet).
 */
function projektAnlegenFehler(e: unknown, konflikt: "projekt" | "kunde"): unknown {
  if (!(e instanceof ApiError)) return e;
  if (e.status === 409) {
    const [path, message] =
      konflikt === "projekt" ? [["projekt", "strasse"], PROJEKT_ANLEGEN_MESSAGES.doppelt] : [["kunde", "email"], PROJEKT_ANLEGEN_MESSAGES.emailVergeben];
    return new ApiError("validation", message, [{ path, message }], 409);
  }
  if (!e.issues) return e;
  return new ApiError(e.code, e.message, e.issues.map((i) => ({ ...i, path: formPfad(i.path) })), e.status);
}

/** A 409 with the generic code means one specific rule on this call; the caller names it. */
async function explain409<T>(call: Promise<T>, message: string): Promise<T> {
  try {
    return await call;
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) throw new ApiError("validation", message, undefined, 409);
    throw e;
  }
}

const O = (projektId: string, suffix = "") => `/projekte/${projektId}${suffix}`;

/* ---------------- implementation ---------------- */

export const httpApi: Api = {
  fehlermeldung: {
    senden: (meldung) => post<void>("/fehlermeldungen", meldung),
  },
  session: {
    async login(email, password): Promise<LoginResult> {
      return supabaseAuth.supabase ? supabaseLogin(email, password) : demoLogin(email);
    },
    async loginWithGoogle() {
      throw notAvailable("Die Google-Anmeldung");
    },
    async verifyTotp(code) {
      return completeSecondFactor(code, "sign-in");
    },
    async enrollTotp() {
      if (!supabaseAuth.supabase) throw notAvailable("Die Zwei-Faktor-Einrichtung");
      return supabaseAuth.enrollTotp();
    },
    async confirmTotp(code) {
      return completeSecondFactor(code, "enrollment");
    },
    async logout() {
      await supabaseAuth.signOut();
      writeCookie(TOKEN_COOKIE, null);
      writeCookie(SESSION_COOKIE, null);
    },
    async invitation() {
      throw notAvailable("Die Einladung");
    },
    async register() {
      throw notAvailable("Die Registrierung");
    },
    async registerWithGoogle() {
      throw notAvailable("Die Registrierung");
    },
    async checkEmail(email) {
      requireSupabase("Die Anmeldung per E-Mail");
      return (await post<{ status: AnmeldeStatus }>("/anmeldung/status", { email: email.trim() })).status;
    },
    async sendLoginCode(email) {
      requireSupabase("Die Anmeldung per E-Mail");
      await post("/anmeldung/code", { email: email.trim() });
      return {};
    },
    async verifyLoginCode(email, code) {
      requireSupabase("Die Anmeldung per E-Mail");
      clearLocalSession();
      await supabaseAuth.verifyEmailCode(email, code);
    },
    async setPassword(password) {
      requireSupabase("Das Setzen des Passworts");
      const user = await supabaseAuth.currentUser();
      await supabaseAuth.updatePassword(password);
      return establishSession(user);
    },
    async changePassword(currentPassword, newPassword) {
      requireSupabase("Das Ändern des Passworts");
      try {
        await post("/konto/passwort", { aktuellesPasswort: currentPassword, neuesPasswort: newPassword });
      } catch (err) {
        throw withCurrentPasswordPath(err);
      }
    },
  },

  projekte: {
    async listMine() {
      const list = await get<ApiProjekt[]>("/projekte");
      return Promise.all(
        list.map(async (p) => ({
          id: p.id,
          objekt: objektLabel(p),
          vertragsstatus: statusOf(p),
          portalFreigeschaltet: p.portalFreigeschaltet === true,
          progress: projektProgress(await loadFull(p.id)),
        })),
      );
    },
    async mine(id) {
      const projektId = id ?? (await get<ApiProjekt[]>("/projekte"))[0]?.id;
      if (!projektId) throw new ApiError("notfound", "Für Ihr Konto ist noch kein Projekt hinterlegt.");
      return loadKundeProjekt(projektId);
    },
    async list() {
      return toProjektListe(await get<ApiUebersicht>("/admin/uebersicht"));
    },
    async get(id) {
      return isAdmin() ? loadFull(id) : loadKundeProjekt(id);
    },
    async saveSection(id, key, data) {
      const admin = isAdmin();
      await SAVERS[key](await loadParts(id, admin), data as never, admin);
      return admin ? loadFull(id) : loadKundeProjekt(id);
    },
    async setStatus(id, status) {
      await patch(`/projekte/${id}`, { vertragsstatus: status });
      return { projekt: await loadFull(id) };
    },
    async audit(id) {
      return get<AuditEntry[]>(`/admin/projekte/${id}/audit`);
    },
    async bereitschaft(id) {
      return abrechnungsbereitschaftSchema.parse(await get<unknown>(`/admin/projekte/${id}/abrechnungsbereitschaft`));
    },
    async create(vermieter, input) {
      const projekt = {
        projektname: nullIfEmpty(input.projektname),
        objektStrasse: nullIfEmpty(input.strasse),
        objektHausnummer: nullIfEmpty(input.hausnummer),
        objektPlz: nullIfEmpty(input.plz),
        objektOrt: nullIfEmpty(input.ort),
        vertragsstatus: input.vertragsstatus,
      };
      const call =
        "kundeId" in vermieter
          ? post<ApiProjekt>(`/admin/kunden/${vermieter.kundeId}/projekte`, projekt)
          : post<ApiProjekt>("/admin/projekte", { kunde: neuerKundeBody(vermieter.neu), projekt });
      try {
        return { id: (await call).id };
      } catch (e) {
        throw projektAnlegenFehler(e, "kundeId" in vermieter ? "projekt" : "kunde");
      }
    },
    async remove(id) {
      try {
        await request("DELETE", `/admin/projekte/${id}`);
      } catch (e) {
        // The only 409 this route answers is in_use: the Projekt still has Stromverträge.
        if (e instanceof ApiError && e.status === 409) throw new ApiError("validation", PROJEKT_IN_USE_MESSAGE);
        throw e;
      }
    },
  },

  /** Termine move to Calendly and the chat assistant was dropped: both are empty here. */
  abrechnung: {
    async uebersicht(jahr) {
      return get(`/admin/abrechnung?jahr=${jahr}`);
    },
    async detail(projektId, jahr) {
      return get(`/admin/projekte/${projektId}/abrechnung/${jahr}`);
    },
    async update(projektId, jahr, input) {
      return patch(`/admin/projekte/${projektId}/abrechnung/${jahr}`, input);
    },
    async setZaehler(projektId, jahr, zaehlerId, input) {
      return put(`/admin/projekte/${projektId}/abrechnung/${jahr}/zaehler/${zaehlerId}`, input);
    },
    async erstellen(projektId, jahr) {
      return request("POST", `/admin/projekte/${projektId}/abrechnung/${jahr}/erstellen`);
    },
    async saveStand(projektId, input) {
      return post(`/admin/projekte/${projektId}/zaehlerstaende`, input);
    },
    async importStaende(projektId, input) {
      return post(`/admin/projekte/${projektId}/zaehlerstaende/import`, input);
    },
    async deleteStand(projektId, standId) {
      await request("DELETE", `/admin/projekte/${projektId}/zaehlerstaende/${standId}`);
    },
  },

  termine: {
    team: async () => [],
    availability: async () => [],
    list: async () => [],
    async book() {
      throw new ApiError("forbidden", "Termine buchen Sie über Calendly.");
    },
    async cancel() {
      throw new ApiError("forbidden", "Termine verwalten Sie über Calendly.");
    },
  },

  chat: {
    history: async () => [],
    async ask(question) {
      const reply: ChatMessage = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: `Der Chat-Assistent ist nicht mehr verfügbar. Ihre Frage „${question.trim()}“ beantwortet Ihnen das D4D-Team gern direkt.`,
        at: new Date().toISOString(),
        handoff: true,
        feedback: null,
      };
      return reply;
    },
    feedback: async () => undefined,
    clear: async () => undefined,
  },

  admin: {
    async kunden() {
      return (await get<ApiKunde[]>("/admin/kunden")).map(toKundeOption);
    },
    outbox: async () => [],
    async invitations() {
      throw notAvailable("Einladungen");
    },
    async invite() {
      throw notAvailable("Einladungen");
    },
    async audit({ actorRole, cursor }) {
      const query = new URLSearchParams({ limit: "50", ...(actorRole ? { actorRole } : {}), ...(cursor ? { cursor } : {}) });
      return get<AuditPage>(`/admin/audit?${query}`);
    },
    async sendInvite(projektId) {
      const { kundeId } = await get<ApiProjekt>(`/projekte/${projektId}`);
      return post<{ email: string }>(`/admin/kunden/${kundeId}/einladen`, {});
    },
  },

  zaehler: {
    async list(projektId) {
      return (await get<ApiZaehler[]>(O(projektId, "/zaehler"))).map(toZaehlerDaten);
    },
    async create(projektId, input) {
      return toZaehlerDaten(await post<ApiZaehler>(O(projektId, "/zaehler"), zaehlerBody(input)));
    },
    async update(projektId, zaehlerId, input) {
      return toZaehlerDaten(await patch<ApiZaehler>(O(projektId, `/zaehler/${zaehlerId}`), zaehlerBody(input)));
    },
    async remove(projektId, zaehlerId) {
      await explain409(request("DELETE", O(projektId, `/zaehler/${zaehlerId}`)), ONBOARDING_MESSAGES.zaehlerInUse);
    },
  },

  belegungen: {
    async list(projektId) {
      return (await get<ApiBelegung[]>(O(projektId, "/belegungen"))).map(toBelegung);
    },
    async create(projektId, zaehlerId, input: BelegungInput) {
      const row = post<ApiBelegung>(O(projektId, `/zaehler/${zaehlerId}/belegungen`), input);
      return toBelegung(await explain409(row, ONBOARDING_MESSAGES.mieterVorhanden));
    },
    async update(projektId, belegungId, input) {
      return toBelegung(await patch<ApiBelegung>(O(projektId, `/belegungen/${belegungId}`), input));
    },
    async beenden(projektId, belegungId, input) {
      return toBelegung(await post<ApiBelegung>(O(projektId, `/belegungen/${belegungId}/beenden`), input));
    },
    async mieterwechsel(projektId, zaehlerId, input) {
      const res = await post<{ beendet: ApiBelegung; neu: ApiBelegung }>(O(projektId, `/zaehler/${zaehlerId}/mieterwechsel`), input);
      return { beendet: toBelegung(res.beendet), neu: toBelegung(res.neu) };
    },
  },

  stromvertraege: {
    async list(projektId) {
      return (await get<ApiVertrag[]>(O(projektId, "/stromvertraege"))).map(toStromvertrag);
    },
    async create(projektId, input) {
      const row = post<ApiVertragRow>(O(projektId, "/stromvertraege"), vertragBody(input));
      return toStromvertrag(await explain409(row, ONBOARDING_MESSAGES.vertragLaeuft));
    },
    async update(projektId, vertragId, input) {
      return toStromvertrag(await patch<ApiVertragRow>(O(projektId, `/stromvertraege/${vertragId}`), vertragBody(input)));
    },
    async remove(projektId, vertragId) {
      await explain409(request("DELETE", O(projektId, `/stromvertraege/${vertragId}`)), ONBOARDING_MESSAGES.vertragAbgerechnet);
    },
  },

  /** The standard conditions are the Projekt's default prices; contracts hold copies, so saving them changes no contract. */
  konditionen: {
    async get(projektId) {
      return toKonditionen(await get<ApiProjekt>(O(projektId)));
    },
    async save(projektId, input) {
      const body = {
        pvArbeitspreisDefault: input.pvArbeitspreis,
        reststrompreisDefault: input.reststrompreis,
        grundgebuehrDefault: input.grundgebuehr,
        ...("pvAnteilPrognose" in input ? { pvAnteilPrognose: input.pvAnteilPrognose } : {}),
      };
      return toKonditionen(await patch<ApiProjekt>(O(projektId), body));
    },
    async uebernehmen(projektId) {
      return post<{ aktualisiert: number }>(O(projektId, "/konditionen/uebernehmen"), {});
    },
  },

  netzdaten: {
    async get(projektId) {
      return toNetzdaten(await get<ApiProjekt>(O(projektId)));
    },
    async save(projektId, input) {
      return toNetzdaten(await patch<ApiProjekt>(O(projektId), input));
    },
  },

  installation: {
    async get(projektId) {
      return toInstallation(await get<ApiProjekt>(O(projektId)));
    },
    async save(projektId, input) {
      return toInstallation(await patch<ApiProjekt>(O(projektId), { installationTermin: nullIfEmpty(input.termin), installationTodos: input.todos }));
    },
    async melden(projektId) {
      return toInstallation(await post<ApiProjekt>(O(projektId, "/installation/melden"), {}));
    },
    async setStatus(projektId, status) {
      return toInstallation(await patch<ApiProjekt>(O(projektId), { installationStatus: status }));
    },
    async setSendungsnummer(projektId, sendungsnummer) {
      return toInstallation(await patch<ApiProjekt>(O(projektId), { installationSendungsnummer: nullIfEmpty(sendungsnummer) }));
    },
  },

  dev: {
    async resetDemoData() {
      throw new ApiError("forbidden", "Lokal setzen Sie die Daten mit npm run db:local -w @d4d/api zurück.");
    },
  },
};
