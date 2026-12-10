import {
  adressSchluessel,
  isPortalUnlocked,
  invitationInputSchema,
  MIN_PASSWORD_LENGTH,
  projektProgress,
  registrationSchema,
  sectionSchemaFor,
  stepState,
  summarizeBereitschaft,
  terminInputSchema,
  toKundeView,
  type AuditEntry,
  type ChatMessage,
  type AnmeldeStatus,
  type DayAvailability,
  type Invitation,
  type InvitationPreview,
  type KontoStatus,
  type LastChange,
  type KundeOption,
  type NeuerKunde,
  type NeuesProjekt,
  type Termin,
  type Projekt,
  type ProjektSummary,
  type SectionKey,
  type SessionUser,
  type Vertragsstatus,
} from "@d4d/shared";
import { uid } from "@/lib/utils";
import { cookieAttributes, SESSION_COOKIE, type Session } from "@/lib/session";
import { ApiError, PROJEKT_ANLEGEN_MESSAGES, PROJEKT_IN_USE_MESSAGE } from "@/lib/api/errors";
import type { Api, LoginResult } from "@/lib/api";
import { accessible, need, needAdmin, wait } from "./access";
import { mockAbrechnung } from "./abrechnung";
import { audit, mockOnboarding } from "./onboarding";
import { loadDb, resetDb, saveDb } from "./store";
import { DEMO_GOOGLE_EMAIL, DEMO_TEAM, type MockDb, type MockKunde, type MockProjekt, type MockUser } from "./seed";
import { composeAnswer, retrieve } from "./rag";
import { mockBereitschaft } from "./bereitschaft";

/* ---------------- session cookie (client) ---------------- */

function writeSession(s: Session | null) {
  document.cookie = s
    ? `${SESSION_COOKIE}=${encodeURIComponent(JSON.stringify(s))}${cookieAttributes()}`
    : `${SESSION_COOKIE}=${cookieAttributes(0)}`;
}

const toUser = (u: MockUser): SessionUser => ({ id: u.id, email: u.email, name: u.name, role: u.role, mfaEnabled: u.mfaEnabled });

/* ---------------- helpers ---------------- */

const view = (role: Session["role"], p: Projekt) => (role === "admin" ? p : toKundeView(p));

/** Names of the changed fields only, never their values, like the API's audit log. */
function diff(before: object, after: object): string[] {
  const out: string[] = [];
  for (const k of Object.keys(after)) {
    const a = (before as Record<string, unknown>)[k];
    const b = (after as Record<string, unknown>)[k];
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push(k);
  }
  return out;
}

/** The audit list is kept newest first. */
function lastChange(audit: AuditEntry[], projektId: string): LastChange | null {
  const newest = audit.find((a) => a.projektId === projektId);
  return newest ? { at: newest.at, actorEmail: newest.actorEmail, actorRole: newest.actorRole } : null;
}

const SIGN_IN_DEDUPE_MS = 30 * 60 * 1000;

/** Mirrors recordSignIn in the API: one sign-in entry per user within 30 minutes. */
function recordSignIn(u: MockUser) {
  const db = loadDb();
  const since = Date.now() - SIGN_IN_DEDUPE_MS;
  if (db.audit.some((a) => a.entitaet === "anmeldung" && a.aktion === "anmelden" && a.actorEmail === u.email && Date.parse(a.at) > since)) return;
  audit(db, u, null, "anmeldung", "anmelden", []);
  saveDb(db);
}

/** Opens the session for a user whose first factor (password or Google) is verified. */
function startSession(u: MockUser): LoginResult {
  if (u.role === "kunde") {
    writeSession({ uid: u.id, email: u.email, name: u.name, role: "kunde", mfa: true });
    recordSignIn(u);
    return { status: "ok", user: toUser(u) };
  }
  if (u.mfaEnabled) {
    sessionStorage.setItem(PENDING, u.id);
    return { status: "totp_required" };
  }
  // Admin without 2FA: limited session, may only reach the enrollment page.
  writeSession({ uid: u.id, email: u.email, name: u.name, role: "admin", mfa: false });
  return { status: "totp_enrollment_required" };
}

function kontoStatus(db: MockDb, p: Projekt): KontoStatus {
  if (db.users.some((u) => u.id === p.ownerUserId)) return "aktiv";
  return db.invitations.some((i) => i.projektId === p.id && !i.acceptedAt) ? "eingeladen" : "keine_einladung";
}

const objektLabel = (p: MockProjekt) => {
  const a = p.basisdaten.objektadresse;
  return `${a.strasse} ${a.hausnummer}, ${a.plz} ${a.ort}`.replace(/^[\s,]+|[\s,]+$/g, "") || p.projektname || "Projekt";
};

/** Landlords registered without a Projekt, plus the owners of every Projekt (contact taken from their first one). */
function allKunden(db: MockDb): MockKunde[] {
  const owners = new Map<string, MockKunde>(db.kunden.map((k) => [k.id, k]));
  for (const p of db.projekte) {
    if (!owners.has(p.ownerUserId)) owners.set(p.ownerUserId, { id: p.ownerUserId, firma: "", ...p.basisdaten.kontakt });
  }
  return [...owners.values()];
}

const toKundeOption = (k: MockKunde): KundeOption => ({ id: k.id, name: k.firma || `${k.vorname} ${k.nachname}`.trim(), email: k.email });

const EMPTY_ADRESSE = { strasse: "", hausnummer: "", plz: "", ort: "" };

const feldFehler = (path: string[], message: string) => new ApiError("validation", message, [{ path, message }]);

/** Not stored yet: the caller pushes it once the building passes its checks. The API answers a used email with 409. */
function neuerMockKunde(db: MockDb, input: NeuerKunde): MockKunde {
  const email = input.email.trim().toLowerCase();
  if (allKunden(db).some((k) => k.email.toLowerCase() === email)) throw feldFehler(["kunde", "email"], PROJEKT_ANLEGEN_MESSAGES.emailVergeben);
  return { ...input, email, id: uid("u") };
}

function emptyProjekt(kunde: MockKunde, input: NeuesProjekt): MockProjekt {
  return {
    id: uid("p"),
    ownerUserId: kunde.id,
    projektname: input.projektname,
    vertragsstatus: input.vertragsstatus,
    basisdaten: {
      objektadresse: { strasse: input.strasse, hausnummer: input.hausnummer, plz: input.plz, ort: input.ort },
      kontakt: { vorname: kunde.vorname, nachname: kunde.nachname, email: kunde.email, telefon: kunde.telefon },
      rechnungsadresse: EMPTY_ADRESSE,
    },
    mieter: [],
    weitereZaehler: [],
    preise: { arbeitspreisPv: null, arbeitspreisReststrom: null, grundgebuehr: null, startdatum: "" },
    steuer: { umsatzsteuerpflichtig: null, ustId: "", reststromtarif: null },
    bemerkung: { kundeNotiz: "", interneNotiz: "" },
    updatedAt: new Date().toISOString(),
  };
}

/** Replaces any open invitation of the projekt, so "send again" always yields one valid link. */
function issueInvitation(db: MockDb, s: Session, p: Projekt, email: string): Invitation {
  db.invitations = db.invitations.filter((i) => i.projektId !== p.id || i.acceptedAt);
  audit(db, s, p.id, "kunde", "aendern", ["einladung"]);
  const invitation: Invitation = {
    id: uid("inv"),
    projektId: p.id,
    objekt: objektLabel(p),
    email,
    token: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    acceptedAt: null,
  };
  db.invitations.unshift(invitation);
  db.outbox.unshift({
    id: uid("mail"),
    at: invitation.createdAt,
    to: email,
    subject: "Ihr Zugang zum Dach für Dach Kundenportal ist bereit",
    projektId: p.id,
    link: "/login",
  });
  return invitation;
}

function checkNewPassword(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new ApiError("validation", `Mindestens ${MIN_PASSWORD_LENGTH} Zeichen.`, [{ path: ["password"], message: `Mindestens ${MIN_PASSWORD_LENGTH} Zeichen.` }]);
  }
}

const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A landlord an admin created who has no login yet: the real API calls this "erstanmeldung". */
function kundeWithoutLogin(db: MockDb, email: string): MockKunde | undefined {
  return allKunden(db).find((k) => sameEmail(k.email, email) && !db.users.some((u) => u.id === k.id));
}

function statusOf(db: MockDb, email: string): AnmeldeStatus {
  const u = db.users.find((x) => sameEmail(x.email, email));
  if (u) return "passwort";
  return kundeWithoutLogin(db, email) ? "erstanmeldung" : "unbekannt";
}

/** The code step of the login, kept until the password is set, like the session Supabase opens after the code. */
const LOGIN_CODE = "d4d-mock-login-code";

type PendingCode = { email: string; code: string; sentAt: number; attempts: number; resends: number; verified: boolean };

const CODE_LIFETIME_MS = 10 * 60 * 1000;
/** Counted per email, across resends, so a new code does not reset the guesses. */
const MAX_CODE_ATTEMPTS = 5;
const MAX_CODE_RESENDS = 3;
const LOCKED_OUT = "Zu viele Versuche. Bitte melden Sie sich später erneut an.";

function pendingCode(email: string): PendingCode {
  const raw = sessionStorage.getItem(LOGIN_CODE);
  const pending = raw ? (JSON.parse(raw) as PendingCode) : null;
  if (!pending || !sameEmail(pending.email, email)) throw new ApiError("unauthorized", "Bitte fordern Sie einen neuen Code an.");
  return pending;
}

const savePendingCode = (pending: PendingCode) => sessionStorage.setItem(LOGIN_CODE, JSON.stringify(pending));

const sixDigitCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");

/** Simulates the code email; the code only reaches the screen through `demoCode`. */
function sendCode(email: string, attempts: number, resends: number): string {
  const code = sixDigitCode();
  savePendingCode({ email, code, sentAt: Date.now(), attempts, resends, verified: false });
  const db = loadDb();
  db.outbox.unshift({ id: uid("mail"), at: new Date().toISOString(), to: email, subject: "Ihr Anmeldecode für das Kundenportal", projektId: "" });
  saveDb(db);
  return code;
}

function checkCode(pending: PendingCode, code: string) {
  if (pending.attempts >= MAX_CODE_ATTEMPTS) throw new ApiError("invalid_code", LOCKED_OUT);
  if (Date.now() - pending.sentAt > CODE_LIFETIME_MS) {
    throw new ApiError("invalid_code", "Der Code ist abgelaufen. Bitte fordern Sie einen neuen Code an.");
  }
  if (code.trim() !== pending.code) {
    savePendingCode({ ...pending, attempts: pending.attempts + 1 });
    throw new ApiError("invalid_code", "Der Code stimmt nicht. Bitte prüfen Sie die E-Mail.");
  }
}

/** First login: the landlord's account is created now, with the chosen password. Open invitations of their buildings count as accepted. */
function createLogin(db: MockDb, k: MockKunde, password: string): MockUser {
  const user: MockUser = { id: k.id, email: k.email, name: `${k.vorname} ${k.nachname}`.trim(), role: "kunde", password, mfaEnabled: false };
  db.users.push(user);
  const projektIds = new Set(db.projekte.filter((p) => p.ownerUserId === k.id).map((p) => p.id));
  for (const inv of db.invitations) if (projektIds.has(inv.projektId) && !inv.acceptedAt) inv.acceptedAt = new Date().toISOString();
  return user;
}

function openInvitation(db: MockDb, token: string): Invitation {
  const inv = db.invitations.find((i) => i.token === token && !i.acceptedAt);
  if (!inv) throw new ApiError("notfound", "Dieser Einladungslink ist ungültig oder wurde bereits verwendet.");
  return inv;
}

function acceptInvitation(token: string, password: string): SessionUser {
  const db = loadDb();
  const inv = openInvitation(db, token);
  const p = db.projekte.find((x) => x.id === inv.projektId);
  if (!p) throw new ApiError("notfound", "Projekt nicht gefunden.");
  const user: MockUser = {
    id: p.ownerUserId,
    email: inv.email,
    name: `${p.basisdaten.kontakt.vorname} ${p.basisdaten.kontakt.nachname}`.trim(),
    role: "kunde",
    password,
    mfaEnabled: false,
  };
  db.users.push(user);
  inv.acceptedAt = new Date().toISOString();
  saveDb(db);
  writeSession({ uid: user.id, email: user.email, name: user.name, role: "kunde", mfa: true });
  return toUser(user);
}

const isSixDigits = (c: string) => /^\d{6}$/.test(c.trim());
const PENDING = "d4d-mock-pending";
const ENROLL = "d4d-mock-enroll";

/* ---------------- termine helpers ---------------- */

const SLOT_TIMES = ["09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00"];
const DURATION_MIN = 30;

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Wall-clock slot as a local-time ISO-like string without zone, e.g. 2026-11-04T10:00 */
const slotKey = (date: string, time: string) => `${date}T${time}`;

function openSlots(personId: string, taken: Set<string>): DayAvailability[] {
  const out: DayAvailability[] = [];
  const day = new Date();
  day.setDate(day.getDate() + 1);
  while (out.length < 10) {
    if (day.getDay() !== 0 && day.getDay() !== 6) {
      const date = ymd(day);
      // some slots are "busy" so the picker looks real; deterministic per person, day and time
      const times = SLOT_TIMES.filter((t) => hash(`${personId}${date}${t}`) % 3 !== 0 && !taken.has(`${personId}|${slotKey(date, t)}`));
      out.push({ date, times });
    }
    day.setDate(day.getDate() + 1);
  }
  return out;
}

/* ---------------- implementation ---------------- */

export const mockApi: Api = {
  fehlermeldung: {
    async senden(meldung) {
      await wait();
      const { screenshot, ...rest } = meldung;
      console.info("[mock] Fehlermeldung, im Live-Betrieb per E-Mail an D4D:", { ...rest, screenshot: screenshot ? `${Math.round(screenshot.length / 1024)} KB` : null });
    },
  },
  session: {
    async login(email, password): Promise<LoginResult> {
      await wait();
      const db = loadDb();
      const u = db.users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
      if (!u || u.password !== password) throw new ApiError("invalid_credentials", "E-Mail oder Passwort stimmt nicht.");
      return startSession(u);
    },

    async loginWithGoogle(): Promise<LoginResult> {
      await wait(400);
      const u = loadDb().users.find((x) => x.email === DEMO_GOOGLE_EMAIL);
      if (!u) throw new ApiError("unauthorized", "Für dieses Google-Konto liegt keine Einladung vor.");
      return startSession(u);
    },

    async verifyTotp(code) {
      await wait();
      const id = sessionStorage.getItem(PENDING);
      const u = loadDb().users.find((x) => x.id === id);
      if (!u) throw new ApiError("unauthorized", "Anmeldung abgelaufen. Bitte erneut anmelden.");
      if (!isSixDigits(code)) throw new ApiError("invalid_code", "Der Code muss aus sechs Ziffern bestehen.");
      sessionStorage.removeItem(PENDING);
      writeSession({ uid: u.id, email: u.email, name: u.name, role: u.role, mfa: true });
      recordSignIn(u);
      return toUser(u);
    },

    async enrollTotp() {
      await wait();
      const s = need();
      if (s.role !== "admin") throw new ApiError("forbidden", "Kein Zugriff.");
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
      const secret = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => alphabet[b % 32]).join("");
      sessionStorage.setItem(ENROLL, secret);
      return { secret };
    },

    async confirmTotp(code) {
      await wait();
      const s = need();
      if (s.role !== "admin" || !sessionStorage.getItem(ENROLL)) throw new ApiError("forbidden", "Einrichtung nicht gestartet.");
      if (!isSixDigits(code)) throw new ApiError("invalid_code", "Der Code muss aus sechs Ziffern bestehen.");
      const db = loadDb();
      const u = db.users.find((x) => x.id === s.uid);
      if (!u) throw new ApiError("unauthorized", "Konto nicht gefunden.");
      u.mfaEnabled = true;
      saveDb(db);
      sessionStorage.removeItem(ENROLL);
      writeSession({ ...s, mfa: true });
      recordSignIn(u);
      return toUser(u);
    },

    async logout() {
      await wait(60);
      writeSession(null);
      sessionStorage.removeItem(PENDING);
      sessionStorage.removeItem(ENROLL);
    },

    async invitation(token): Promise<InvitationPreview> {
      await wait();
      const db = loadDb();
      const inv = openInvitation(db, token);
      const p = db.projekte.find((x) => x.id === inv.projektId);
      const k = p?.basisdaten.kontakt;
      return { email: inv.email, name: k ? `${k.vorname} ${k.nachname}`.trim() : "", objekt: inv.objekt };
    },

    async register(token, password) {
      await wait(300);
      const parsed = registrationSchema.safeParse({ password });
      if (!parsed.success) {
        throw new ApiError("validation", "Bitte prüfen Sie Ihre Eingaben.", parsed.error.issues.map((i) => ({ path: i.path, message: i.message })));
      }
      return acceptInvitation(token, parsed.data.password);
    },

    async registerWithGoogle(token) {
      await wait(400);
      return acceptInvitation(token, crypto.randomUUID());
    },

    async checkEmail(email) {
      await wait();
      return statusOf(loadDb(), email);
    },

    async sendLoginCode(email) {
      await wait();
      if (statusOf(loadDb(), email) === "unbekannt") throw new ApiError("notfound", "Für diese E-Mail-Adresse ist kein Zugang hinterlegt. Bitte wenden Sie sich an Dach für Dach.");
      writeSession(null);
      const previous = sessionStorage.getItem(LOGIN_CODE);
      const before = previous ? (JSON.parse(previous) as PendingCode) : null;
      const sameInbox = before !== null && sameEmail(before.email, email);
      if (sameInbox && (before.attempts >= MAX_CODE_ATTEMPTS || before.resends >= MAX_CODE_RESENDS)) throw new ApiError("invalid_code", LOCKED_OUT);
      return { demoCode: sendCode(email, sameInbox ? before.attempts : 0, sameInbox ? before.resends + 1 : 0) };
    },

    async verifyLoginCode(email, code) {
      await wait();
      const pending = pendingCode(email);
      checkCode(pending, code);
      savePendingCode({ ...pending, verified: true });
    },

    async setPassword(password) {
      await wait(300);
      checkNewPassword(password);
      const raw = sessionStorage.getItem(LOGIN_CODE);
      const pending = raw ? (JSON.parse(raw) as PendingCode) : null;
      if (!pending?.verified) throw new ApiError("unauthorized", "Bitte bestätigen Sie zuerst den Code aus der E-Mail.");
      const db = loadDb();
      const existing = db.users.find((x) => sameEmail(x.email, pending.email));
      const kunde = existing ? undefined : kundeWithoutLogin(db, pending.email);
      if (!existing && !kunde) throw new ApiError("notfound", "Für diese E-Mail-Adresse ist kein Zugang hinterlegt.");
      const user = existing ?? createLogin(db, kunde as MockKunde, password);
      user.password = password;
      saveDb(db);
      sessionStorage.removeItem(LOGIN_CODE);
      return startSession(user);
    },

    async changePassword(currentPassword, newPassword) {
      await wait(300);
      const s = need();
      const db = loadDb();
      const u = db.users.find((x) => x.id === s.uid);
      if (!u) throw new ApiError("unauthorized", "Konto nicht gefunden.");
      if (u.password !== currentPassword) {
        throw new ApiError("validation", "Das aktuelle Passwort ist falsch.", [{ path: ["current"], message: "Das aktuelle Passwort ist falsch." }]);
      }
      checkNewPassword(newPassword);
      if (newPassword === currentPassword) throw new ApiError("validation", "Das neue Passwort muss sich vom bisherigen unterscheiden.");
      u.password = newPassword;
      audit(db, s, null, "anmeldung", "aendern", ["passwort"]);
      saveDb(db);
    },
  },

  projekte: {
    async listMine(): Promise<ProjektSummary[]> {
      await wait();
      const s = need();
      return loadDb()
        .projekte.filter((p) => p.ownerUserId === s.uid)
        .map((p) => ({
          id: p.id,
          objekt: objektLabel(p),
          vertragsstatus: p.vertragsstatus,
          portalFreigeschaltet: isPortalUnlocked(p.vertragsstatus),
          progress: projektProgress(p),
        }));
    },

    async mine(id) {
      await wait();
      const s = need();
      const own = loadDb().projekte.filter((x) => x.ownerUserId === s.uid);
      const p = id ? own.find((x) => x.id === id) : own[0];
      if (!p) throw new ApiError("notfound", "Für Ihr Konto ist noch kein Projekt hinterlegt.");
      return toKundeView(p);
    },

    async list() {
      await wait();
      needAdmin();
      const db = loadDb();
      return db.projekte.map((p) => ({
        id: p.id,
        objekt: objektLabel(p),
        vermieterName: `${p.basisdaten.kontakt.vorname} ${p.basisdaten.kontakt.nachname}`.trim(),
        vermieterEmail: p.basisdaten.kontakt.email,
        vertragsstatus: p.vertragsstatus,
        progress: projektProgress(p),
        onboarding: stepState({
          basisdaten: p.basisdaten,
          steuer: p.steuer,
          zaehler: db.zaehler.filter((z) => z.projektId === p.id),
          vertraege: db.stromvertraege.filter((v) => db.zaehler.some((z) => z.id === v.zaehlerId && z.projektId === p.id)),
          installationStatus: p.installation?.status ?? null,
          portalFreigeschaltet: isPortalUnlocked(p.vertragsstatus),
        }),
        konto: kontoStatus(db, p),
        mieterCount: p.mieter.length,
        bereitschaft: summarizeBereitschaft(mockBereitschaft(p).checks),
        updatedAt: p.updatedAt,
        zuletztGeaendert: lastChange(db.audit, p.id),
      }));
    },

    async get(id) {
      await wait();
      const s = need();
      return view(s.role, accessible(s, loadDb().projekte, id));
    },

    async saveSection(id, key: SectionKey, data) {
      await wait();
      const s = need();
      const db = loadDb();
      const p = accessible(s, db.projekte, id);

      const parsed = sectionSchemaFor(s.role, key).safeParse(data);
      if (!parsed.success) {
        throw new ApiError(
          "validation",
          "Bitte prüfen Sie Ihre Eingaben.",
          parsed.error.issues.map((i) => ({ path: i.path, message: i.message })),
        );
      }
      const v = parsed.data;
      const before = structuredClone(p[key]);

      if (key === "mieter") p.mieter = v.mieter;
      else if (key === "weitereZaehler") p.weitereZaehler = v.zaehler;
      else if (key === "bemerkung") {
        p.bemerkung.kundeNotiz = v.kundeNotiz;
        if (s.role === "admin") p.bemerkung.interneNotiz = v.interneNotiz;
      } else {
        (p as unknown as Record<string, unknown>)[key] = v;
      }
      const changes = Array.isArray(before) ? (JSON.stringify(before) === JSON.stringify(p[key]) ? [] : [key]) : diff(before, p[key]);
      // Tax data and the contact live on the landlord's Kunde record in the API, the rest on the Projekt.
      if (changes.length) audit(db, s, p.id, key === "steuer" ? "kunde" : "projekt", "aendern", changes);
      p.updatedAt = new Date().toISOString();
      saveDb(db);
      return view(s.role, p);
    },

    async setStatus(id, status: Vertragsstatus) {
      await wait();
      const s = needAdmin();
      const db = loadDb();
      const p = db.projekte.find((x) => x.id === id);
      if (!p) throw new ApiError("notfound", "Projekt nicht gefunden.");
      const was = p.vertragsstatus;
      p.vertragsstatus = status;
      if (was !== status) audit(db, s, p.id, "projekt", "aendern", ["vertragsstatus"]);
      p.updatedAt = new Date().toISOString();
      let inviteSentTo: string | undefined;
      if (status === "kundenportal" && was !== "kundenportal" && kontoStatus(db, p) === "keine_einladung") {
        inviteSentTo = p.basisdaten.kontakt.email;
        issueInvitation(db, s, p, inviteSentTo);
      }
      saveDb(db);
      return { projekt: p, inviteSentTo };
    },

    async audit(id) {
      await wait(100);
      needAdmin();
      const db = loadDb();
      const owner = db.users.find((u) => u.id === db.projekte.find((p) => p.id === id)?.ownerUserId);
      return db.audit.filter((a) => a.projektId === id || (owner !== undefined && a.entitaet === "anmeldung" && a.actorEmail === owner.email));
    },

    async bereitschaft(id) {
      await wait(100);
      needAdmin();
      const p = loadDb().projekte.find((x) => x.id === id);
      if (!p) throw new ApiError("notfound", "Projekt nicht gefunden.");
      return mockBereitschaft(p);
    },

    /** Mirrors the API: both checks run before anything is stored, so a refused building leaves no new Kunde behind. */
    async create(vermieter, input) {
      await wait();
      const s = needAdmin();
      const db = loadDb();
      const kunde = "kundeId" in vermieter ? allKunden(db).find((k) => k.id === vermieter.kundeId) : neuerMockKunde(db, vermieter.neu);
      if (!kunde) throw new ApiError("notfound", "Vermieter nicht gefunden.");
      const adresse = adressSchluessel(input.strasse, input.hausnummer);
      const doppelt = db.projekte.some((p) => p.ownerUserId === kunde.id && adresse && adressSchluessel(p.basisdaten.objektadresse.strasse, p.basisdaten.objektadresse.hausnummer) === adresse);
      if (doppelt) throw feldFehler(["projekt", "strasse"], PROJEKT_ANLEGEN_MESSAGES.doppelt);
      const p = emptyProjekt(kunde, input);
      if (!("kundeId" in vermieter)) {
        db.kunden.push(kunde);
        audit(db, s, p.id, "kunde", "anlegen", Object.keys(vermieter.neu));
      }
      db.projekte.unshift(p);
      audit(db, s, p.id, "projekt", "anlegen", Object.keys(input));
      saveDb(db);
      return { id: p.id };
    },

    async remove(id) {
      await wait();
      const s = needAdmin();
      const db = loadDb();
      const p = db.projekte.find((x) => x.id === id);
      if (!p) throw new ApiError("notfound", "Projekt nicht gefunden.");
      // Mirrors the API: Mieter (Belegungen) and Stromverträge block the delete.
      const zaehlerIds = new Set(db.zaehler.filter((z) => z.projektId === id).map((z) => z.id));
      const inUse = [...db.belegungen, ...db.stromvertraege].some((row) => zaehlerIds.has(row.zaehlerId));
      if (p.mieter.length > 0 || inUse) throw new ApiError("validation", PROJEKT_IN_USE_MESSAGE);
      db.projekte = db.projekte.filter((x) => x.id !== id);
      db.zaehler = db.zaehler.filter((z) => z.projektId !== id);
      db.invitations = db.invitations.filter((i) => i.projektId !== id);
      audit(db, s, id, "projekt", "loeschen", []);
      saveDb(db);
    },
  },

  termine: {
    async team() {
      await wait(100);
      need();
      return DEMO_TEAM;
    },

    async availability(personId) {
      await wait();
      need();
      const taken = new Set(loadDb().termine.filter((t) => t.status === "bestaetigt").map((t) => `${t.personId}|${t.startsAt}`));
      return openSlots(personId, taken);
    },

    async list() {
      await wait(100);
      const s = need();
      return loadDb()
        .termine.filter((t) => t.userId === s.uid)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    },

    async book(input) {
      await wait(400);
      const s = need();
      const parsed = terminInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new ApiError("validation", "Bitte prüfen Sie Ihre Eingaben.", parsed.error.issues.map((i) => ({ path: i.path, message: i.message })));
      }
      const db = loadDb();
      const person = DEMO_TEAM.find((p) => p.id === parsed.data.personId);
      const projekt = db.projekte.find((p) => p.ownerUserId === s.uid);
      if (!person || !projekt) throw new ApiError("notfound", "Ansprechperson oder Projekt nicht gefunden.");
      // re-check on the server side: the slot may have been taken since the picker loaded
      if (db.termine.some((t) => t.status === "bestaetigt" && t.personId === person.id && t.startsAt === parsed.data.startsAt)) {
        throw new ApiError("validation", "Dieser Termin wurde gerade vergeben. Bitte wählen Sie eine andere Zeit.");
      }
      const termin: Termin = {
        id: uid("termin"),
        userId: s.uid,
        projektId: projekt.id,
        thema: parsed.data.thema,
        personId: person.id,
        personName: person.name,
        startsAt: parsed.data.startsAt,
        dauerMin: DURATION_MIN,
        email: parsed.data.email,
        nachricht: parsed.data.nachricht,
        status: "bestaetigt",
        createdAt: new Date().toISOString(),
      };
      db.termine.push(termin);
      saveDb(db);
      return termin;
    },

    async cancel(id) {
      await wait(200);
      const s = need();
      const db = loadDb();
      const t = db.termine.find((x) => x.id === id && x.userId === s.uid);
      if (!t) throw new ApiError("notfound", "Termin nicht gefunden.");
      t.status = "storniert";
      saveDb(db);
    },
  },

  chat: {
    async history() {
      await wait(100);
      const s = need();
      return loadDb().chat[s.uid] ?? [];
    },

    async ask(question, onEvent) {
      const s = need();
      const t0 = performance.now();
      const userMsg: ChatMessage = { id: uid("msg"), role: "user", content: question.trim(), at: new Date().toISOString() };

      onEvent({ type: "status", text: "Wissensbasis wird durchsucht" });
      await wait(500);
      const r = retrieve(question);
      onEvent({ type: "retrieved", chunks: r.trace });
      onEvent({ type: "status", text: r.hits.length ? "Antwort wird formuliert" : "Keine passende Quelle gefunden" });
      await wait(550);

      const answer = composeAnswer(question, r.hits);
      const words = answer.text.split(/(\s+)/);
      for (let i = 0; i < words.length; i += 2) {
        onEvent({ type: "delta", text: words.slice(i, i + 2).join("") });
        await wait(28);
      }

      const reply: ChatMessage = {
        id: uid("msg"),
        role: "assistant",
        content: answer.text,
        at: new Date().toISOString(),
        sources: answer.sources,
        trace: { retrieved: r.trace, ms: Math.round(performance.now() - t0) },
        handoff: answer.handoff,
        feedback: null,
      };
      const db = loadDb();
      db.chat[s.uid] = [...(db.chat[s.uid] ?? []), userMsg, reply];
      saveDb(db);
      return reply;
    },

    async feedback(messageId, value) {
      await wait(80);
      const s = need();
      const db = loadDb();
      const msg = db.chat[s.uid]?.find((m) => m.id === messageId);
      if (msg) msg.feedback = value;
      saveDb(db);
    },

    async clear() {
      await wait(80);
      const s = need();
      const db = loadDb();
      db.chat[s.uid] = [];
      saveDb(db);
    },
  },

  admin: {
    async kunden() {
      await wait(100);
      needAdmin();
      return allKunden(loadDb()).map(toKundeOption);
    },

    async outbox() {
      await wait(100);
      needAdmin();
      return loadDb().outbox;
    },

    async invitations() {
      await wait(100);
      needAdmin();
      return loadDb().invitations;
    },

    async audit({ actorRole }) {
      await wait(100);
      needAdmin();
      const items = loadDb().audit.filter((a) => !actorRole || a.actorRole === actorRole);
      return { items, nextCursor: null };
    },

    async invite(input) {
      await wait(300);
      const s = needAdmin();
      const parsed = invitationInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new ApiError("validation", "Bitte prüfen Sie Ihre Eingaben.", parsed.error.issues.map((i) => ({ path: i.path, message: i.message })));
      }
      const db = loadDb();
      const p = db.projekte.find((x) => x.id === parsed.data.projektId);
      if (!p) throw new ApiError("notfound", "Projekt nicht gefunden.");
      if (kontoStatus(db, p) === "aktiv") throw new ApiError("validation", "Für dieses Projekt gibt es bereits ein aktives Konto.");
      const invitation = issueInvitation(db, s, p, parsed.data.email);
      saveDb(db);
      return invitation;
    },

    async sendInvite(projektId) {
      await wait(300);
      const s = needAdmin();
      const db = loadDb();
      const p = db.projekte.find((x) => x.id === projektId);
      if (!p) throw new ApiError("notfound", "Projekt nicht gefunden.");
      if (kontoStatus(db, p) === "aktiv") {
        throw new ApiError("validation", "Für dieses Projekt gibt es bereits ein Konto. Bitte weisen Sie den Vermieter auf „Passwort vergessen?“ hin.");
      }
      const email = p.basisdaten.kontakt.email;
      if (!email) throw new ApiError("validation", "Für diesen Vermieter ist keine E-Mail-Adresse hinterlegt. Bitte ergänzen Sie sie in den Basisdaten.");
      issueInvitation(db, s, p, email);
      saveDb(db);
      return { email };
    },
  },

  ...mockOnboarding,

  abrechnung: mockAbrechnung,

  dev: {
    async resetDemoData() {
      resetDb();
    },
  },
};
