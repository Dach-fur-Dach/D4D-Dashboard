import {
  belegungBeendenSchema,
  belegungInputSchema,
  berechneAbschlag,
  INSTALLATION_STATUS,
  installationKundeSchema,
  mieterwechselSchema,
  netzdatenSchema,
  sendungsnummerSchema,
  standardKonditionenAdminSchema,
  standardKonditionenSchema,
  stromvertragAnlegenSchema,
  stromvertragInputSchema,
  zaehlerAdminInputSchema,
  wohnungInputSchema,
  zaehlerKundeInputSchema,
  type AuditEntitaet,
  type AuditAktion,
  type Belegung,
  type BelegungInput,
  type Netzdaten,
  type StandardKonditionen,
  type StandardKonditionenAdminInput,
  type StandardKonditionenInput,
  type Stromvertrag,
  type WohnungDaten,
  type ZaehlerDaten,
} from "@d4d/shared";
import type { ZodType, ZodTypeDef } from "zod";
import type { Api } from "@/lib/api";
import { ApiError, ONBOARDING_MESSAGES } from "@/lib/api/errors";
import { uid } from "@/lib/utils";
import type { Session } from "@/lib/session";
import { accessible, need, needAdmin, wait } from "./access";
import type { MockDb, MockProjekt } from "./seed";
import { NO_INSTALLATION } from "./seed-onboarding";
import { loadDb, saveDb } from "./store";

/*
 * The onboarding methods of the Api against localStorage. Mirrors the API's rules (apps/api/src/services/stromvertrag.ts,
 * belegung.ts): standard conditions copied into new contracts, prices locked unless preiseAbweichend, Abschlag from
 * berechneAbschlag unless typed by hand, tenant history kept on a Mieterwechsel.
 */

type OnboardingApi = Pick<Api, "wohnungen" | "zaehler" | "belegungen" | "stromvertraege" | "konditionen" | "netzdaten" | "installation">;

/* ---------------- helpers ---------------- */

function parse<T>(schema: ZodType<T, ZodTypeDef, unknown>, data: unknown): T {
  const parsed = schema.safeParse(data);
  if (parsed.success) return parsed.data;
  const issues = parsed.error.issues.map((i) => ({ path: i.path, message: i.message }));
  throw new ApiError("validation", issues[0]?.message ?? "Bitte prüfen Sie Ihre Eingaben.", issues);
}

const refuse = (message: string) => new ApiError("validation", message);
const nullIfEmpty = (v: string | null | undefined) => (v === undefined ? undefined : v === null || v.trim() === "" ? null : v.trim());

/** Opens the database and checks access to the Projekt, like projektAccess in the API. */
function open(projektId: string) {
  const s = need();
  const db = loadDb();
  const p = accessible(s, db.projekte, projektId);
  return { s, db, p };
}

export function audit(db: MockDb, s: Pick<Session, "email" | "role">, projektId: string | null, entitaet: AuditEntitaet, aktion: AuditAktion, changes: string[]) {
  db.audit.unshift({ id: uid("a"), projektId, at: new Date().toISOString(), actorEmail: s.email, actorRole: s.role, entitaet, aktion, changes });
}

function touch(db: MockDb, p: MockProjekt) {
  p.updatedAt = new Date().toISOString();
  saveDb(db);
}

function zaehlerIn(db: MockDb, projektId: string, zaehlerId: string): ZaehlerDaten {
  const z = db.zaehler.find((x) => x.id === zaehlerId && x.projektId === projektId);
  if (!z) throw new ApiError("notfound", "Zähler nicht gefunden.");
  return z;
}

/** Like the API's composite foreign key: a Zähler may only point at a Wohnung of its own Projekt. */
function assertWohnung(db: MockDb, projektId: string, wohnungId: string | null | undefined) {
  if (wohnungId && !db.wohnungen.some((w) => w.id === wohnungId && w.projektId === projektId)) throw refuse("Wohnung nicht gefunden.");
}

const inProjekt = (db: MockDb, projektId: string) => new Set(db.zaehler.filter((z) => z.projektId === projektId).map((z) => z.id));

function belegungIn(db: MockDb, projektId: string, belegungId: string): Belegung {
  const b = db.belegungen.find((x) => x.id === belegungId && inProjekt(db, projektId).has(x.zaehlerId));
  if (!b) throw new ApiError("notfound", "Mieter nicht gefunden.");
  return b;
}

function vertragIn(db: MockDb, projektId: string, vertragId: string): Stromvertrag {
  const v = db.stromvertraege.find((x) => x.id === vertragId && inProjekt(db, projektId).has(x.zaehlerId));
  if (!v) throw new ApiError("notfound", "Vertrag nicht gefunden.");
  return v;
}

const runningVertrag = (db: MockDb, zaehlerId: string) => db.stromvertraege.find((v) => v.zaehlerId === zaehlerId && v.bis === null);
const runningBelegung = (db: MockDb, zaehlerId: string) => db.belegungen.find((b) => b.zaehlerId === zaehlerId && b.bis === null);

/** The period checks of the database: an end needs a start and must not lie before it. */
function assertPeriod(row: { von: string | null; bis: string | null }) {
  if (row.bis !== null && (row.von === null || row.bis < row.von)) throw refuse(ONBOARDING_MESSAGES.zeitraum);
}

const NO_NETZDATEN: Netzdaten = {
  netzbetreiber: null,
  messstellenbetreiber: null,
  startdatum: null,
  reststromAnbieter: null,
  reststromTarif: null,
  unterschriftAuftrag: false,
};

/* ---------------- standard conditions and Abschlag ---------------- */

const ctToEur = (ct: number | null) => (ct === null ? null : Math.round(ct * 1000) / 100_000);
const eurToCt = (eur: number) => Math.round(eur * 100_000) / 1000;

/** The mock keeps the standard prices in `preise` (ct/kWh), as the older Preise section shows them. */
function konditionenOf(p: MockProjekt): StandardKonditionen {
  return {
    pvArbeitspreis: ctToEur(p.preise.arbeitspreisPv),
    reststrompreis: ctToEur(p.preise.arbeitspreisReststrom),
    grundgebuehr: p.preise.grundgebuehr,
    pvAnteilPrognose: p.pvAnteilPrognose ?? null,
  };
}

type Preise = Pick<Stromvertrag, "pvArbeitspreis" | "reststrompreis" | "grundgebuehr">;
const PREIS_FELDER = ["pvArbeitspreis", "reststrompreis", "grundgebuehr"] as const;
const ABSCHLAG_FELDER = [...PREIS_FELDER, "verbrauchGeschaetztKwh"] as const;

function abschlagAus(v: Preise & Pick<Stromvertrag, "verbrauchGeschaetztKwh">, pvAnteil: number | null): number | null {
  const { verbrauchGeschaetztKwh, pvArbeitspreis, reststrompreis, grundgebuehr } = v;
  if (verbrauchGeschaetztKwh === null || pvArbeitspreis === null || reststrompreis === null || grundgebuehr === null || pvAnteil === null) return null;
  return berechneAbschlag({ verbrauchKwh: verbrauchGeschaetztKwh, pvArbeitspreis, reststrompreis, grundgebuehr, pvAnteil });
}

function assertPreiseGesperrt(given: Partial<Preise>, gesperrt: Preise) {
  if (PREIS_FELDER.some((k) => given[k] !== undefined && given[k] !== gesperrt[k])) throw refuse(ONBOARDING_MESSAGES.preiseGesperrt);
}

const standardPreise = (k: StandardKonditionen): Preise => ({ pvArbeitspreis: k.pvArbeitspreis, reststrompreis: k.reststrompreis, grundgebuehr: k.grundgebuehr });

/** Forms send "" for an unset date; stored as null like the API does. */
function datesToNull<T extends { von?: string | null; bis?: string | null }>(v: T): T {
  return { ...v, ...(v.von === "" ? { von: null } : {}), ...(v.bis === "" ? { bis: null } : {}) };
}

function insertVertrag(db: MockDb, s: Session, p: MockProjekt, zaehlerId: string, belegungId: string | null, given: Partial<Stromvertrag>): Stromvertrag {
  if (runningVertrag(db, zaehlerId)) throw refuse(ONBOARDING_MESSAGES.vertragLaeuft);
  const k = konditionenOf(p);
  if (!given.preiseAbweichend) assertPreiseGesperrt(given, standardPreise(k));
  const abschlagManuell = given.abschlagManuell ?? (given.monatlicherAbschlag !== undefined && given.monatlicherAbschlag !== null);
  const v: Stromvertrag = {
    id: uid("v"),
    zaehlerId,
    belegungId,
    status: "nicht_erstellt",
    von: null,
    bis: null,
    ...standardPreise(k),
    verbrauchGeschaetztKwh: null,
    monatlicherAbschlag: null,
    preiseAbweichend: false,
    ...given,
    abschlagManuell,
  };
  if (!abschlagManuell) v.monatlicherAbschlag = abschlagAus(v, k.pvAnteilPrognose);
  assertPeriod(v);
  db.stromvertraege.push(v);
  audit(db, s, p.id, "stromvertrag", "anlegen", Object.keys(given));
  return v;
}

function endVertrag(db: MockDb, s: Session, projektId: string, zaehlerId: string, bis: string): Stromvertrag | null {
  const v = runningVertrag(db, zaehlerId);
  if (!v) return null;
  assertPeriod({ von: v.von, bis });
  v.bis = bis;
  audit(db, s, projektId, "stromvertrag", "aendern", ["bis"]);
  return v;
}

/* ---------------- Zähler ---------------- */

const KUNDE_FELDER = { bezeichnung: true, bauart: true, zaehlernummerAlt: true, mieterstrom: true } as const;
const adminExtras = zaehlerAdminInputSchema.omit(KUNDE_FELDER).partial();

/** A kunde may only send the four fields of the landlord's form, like the API's `.strict()` shapes. */
function zaehlerCreateSchema(s: Session) {
  return s.role === "admin" ? zaehlerKundeInputSchema.merge(adminExtras).strict() : zaehlerKundeInputSchema.strict();
}

function zaehlerUpdateSchema(s: Session) {
  const kunde = zaehlerKundeInputSchema.partial();
  return s.role === "admin" ? kunde.merge(adminExtras).strict() : kunde.strict();
}

function applyZaehler(z: ZaehlerDaten, v: Partial<Record<keyof ZaehlerDaten, unknown>>) {
  for (const [key, value] of Object.entries(v)) {
    if (value === undefined) continue;
    (z as unknown as Record<string, unknown>)[key] = typeof value === "string" && key !== "bezeichnung" ? nullIfEmpty(value) : value;
  }
}

/* ---------------- Belegungen ---------------- */

function toBelegung(zaehlerId: string, input: BelegungInput): Belegung {
  return {
    id: uid("b"),
    zaehlerId,
    vorname: input.vorname,
    nachname: input.nachname,
    email: nullIfEmpty(input.email) ?? null,
    rechnungsadresse: nullIfEmpty(input.rechnungsadresse) ?? null,
    von: input.von,
    bis: null,
    anonymisiert: false,
  };
}

/** A running draft contract without counterparty becomes the first tenant's contract, as in the API. */
function adoptDraftVertrag(db: MockDb, s: Session, projektId: string, b: Belegung) {
  const draft = db.stromvertraege.find((v) => v.zaehlerId === b.zaehlerId && v.bis === null && v.belegungId === null && v.status === "nicht_erstellt");
  if (!draft) return;
  draft.belegungId = b.id;
  audit(db, s, projektId, "stromvertrag", "aendern", ["belegungId"]);
}

function endBelegung(db: MockDb, s: Session, projektId: string, b: Belegung, bis: string) {
  if (b.bis) throw refuse(ONBOARDING_MESSAGES.bereitsBeendet);
  assertPeriod({ von: b.von, bis });
  b.bis = bis;
  audit(db, s, projektId, "belegung", "aendern", ["bis"]);
}

/* ---------------- implementation ---------------- */

export const mockOnboarding: OnboardingApi = {
  wohnungen: {
    async list(projektId) {
      await wait(100);
      const { db } = open(projektId);
      return db.wohnungen.filter((w) => w.projektId === projektId);
    },

    async create(projektId, input) {
      await wait();
      const { s, db, p } = open(projektId);
      const v = parse(wohnungInputSchema.strict(), input);
      const w: WohnungDaten = { id: uid("w"), projektId, bezeichnung: v.bezeichnung };
      db.wohnungen.push(w);
      audit(db, s, projektId, "wohnung", "anlegen", ["bezeichnung"]);
      touch(db, p);
      return w;
    },
  },

  zaehler: {
    async list(projektId) {
      await wait(100);
      const { db } = open(projektId);
      return db.zaehler.filter((z) => z.projektId === projektId);
    },

    async create(projektId, input) {
      await wait();
      const { s, db, p } = open(projektId);
      const v = parse(zaehlerCreateSchema(s), input);
      assertWohnung(db, projektId, v.wohnungId);
      const z: ZaehlerDaten = {
        id: uid("z"),
        projektId,
        bezeichnung: v.bezeichnung,
        bauart: null,
        zaehlernummerAlt: null,
        zaehlernummerD4d: null,
        mieterstrom: true,
        art: null,
        wohnungId: null,
        einbaudatum: null,
        lageZaehlerschrank: null,
        melo: null,
        malo: null,
      };
      applyZaehler(z, v);
      db.zaehler.push(z);
      audit(db, s, projektId, "zaehler", "anlegen", Object.keys(v));
      touch(db, p);
      return z;
    },

    async update(projektId, zaehlerId, input) {
      await wait();
      const { s, db, p } = open(projektId);
      const z = zaehlerIn(db, projektId, zaehlerId);
      const v = parse(zaehlerUpdateSchema(s), input);
      if (s.role === "kunde" && v.art !== undefined && (z.art === "pv_erzeugung" || z.art === "summenzaehler")) throw new ApiError("forbidden", "Kein Zugriff.");
      assertWohnung(db, projektId, v.wohnungId);
      applyZaehler(z, v);
      audit(db, s, projektId, "zaehler", "aendern", Object.keys(v));
      touch(db, p);
      return z;
    },

    async remove(projektId, zaehlerId) {
      await wait();
      const { s, db, p } = open(projektId);
      zaehlerIn(db, projektId, zaehlerId);
      if ([...db.belegungen, ...db.stromvertraege].some((row) => row.zaehlerId === zaehlerId)) throw refuse(ONBOARDING_MESSAGES.zaehlerInUse);
      db.zaehler = db.zaehler.filter((z) => z.id !== zaehlerId);
      audit(db, s, projektId, "zaehler", "loeschen", []);
      touch(db, p);
    },
  },

  belegungen: {
    async list(projektId) {
      await wait(100);
      const { db } = open(projektId);
      const ids = inProjekt(db, projektId);
      return db.belegungen.filter((b) => ids.has(b.zaehlerId)).sort((a, b) => (a.von ?? "").localeCompare(b.von ?? ""));
    },

    async create(projektId, zaehlerId, input) {
      await wait();
      const { s, db, p } = open(projektId);
      zaehlerIn(db, projektId, zaehlerId);
      const v = parse(belegungInputSchema, input);
      if (runningBelegung(db, zaehlerId)) throw refuse(ONBOARDING_MESSAGES.mieterVorhanden);
      const b = toBelegung(zaehlerId, v);
      db.belegungen.push(b);
      audit(db, s, projektId, "belegung", "anlegen", Object.keys(v));
      adoptDraftVertrag(db, s, projektId, b);
      touch(db, p);
      return b;
    },

    async update(projektId, belegungId, input) {
      await wait();
      const { s, db, p } = open(projektId);
      const b = belegungIn(db, projektId, belegungId);
      if (b.anonymisiert) throw refuse(ONBOARDING_MESSAGES.anonymisiert);
      const v = parse(belegungInputSchema.partial(), input);
      const next = { ...b, ...v, email: v.email === undefined ? b.email : nullIfEmpty(v.email) ?? null };
      const rechnungsadresse = v.rechnungsadresse === undefined ? b.rechnungsadresse : (nullIfEmpty(v.rechnungsadresse) ?? null);
      assertPeriod(next);
      Object.assign(b, next, { rechnungsadresse });
      audit(db, s, projektId, "belegung", "aendern", Object.keys(v));
      touch(db, p);
      return b;
    },

    async beenden(projektId, belegungId, input) {
      await wait();
      const { s, db, p } = open(projektId);
      const b = belegungIn(db, projektId, belegungId);
      const { bis } = parse(belegungBeendenSchema, input);
      endBelegung(db, s, projektId, b, bis);
      endVertrag(db, s, projektId, b.zaehlerId, bis);
      touch(db, p);
      return b;
    },

    async mieterwechsel(projektId, zaehlerId, input) {
      await wait(300);
      const { s, db, p } = open(projektId);
      zaehlerIn(db, projektId, zaehlerId);
      const v = parse(mieterwechselSchema, input);
      const beendet = runningBelegung(db, zaehlerId);
      if (!beendet) throw refuse(ONBOARDING_MESSAGES.keinMieter);
      endBelegung(db, s, projektId, beendet, v.bis);
      const alterVertrag = endVertrag(db, s, projektId, zaehlerId, v.bis);
      const neu = toBelegung(zaehlerId, v.neu);
      db.belegungen.push(neu);
      audit(db, s, projektId, "belegung", "anlegen", Object.keys(v.neu));
      insertVertrag(db, s, p, zaehlerId, neu.id, { von: v.neu.von, verbrauchGeschaetztKwh: alterVertrag?.verbrauchGeschaetztKwh ?? null });
      touch(db, p);
      return { beendet, neu };
    },
  },

  stromvertraege: {
    async list(projektId) {
      await wait(100);
      const { db } = open(projektId);
      const ids = inProjekt(db, projektId);
      return db.stromvertraege.filter((v) => ids.has(v.zaehlerId)).sort((a, b) => (a.von ?? "").localeCompare(b.von ?? ""));
    },

    async create(projektId, input) {
      await wait();
      const { s, db, p } = open(projektId);
      const { zaehlerId, belegungId, ...given } = datesToNull(parse(stromvertragAnlegenSchema, input));
      zaehlerIn(db, projektId, zaehlerId);
      if (belegungId !== null && !db.belegungen.some((b) => b.id === belegungId && b.zaehlerId === zaehlerId)) {
        throw refuse("Der Mieter gehört zu einem anderen Zähler.");
      }
      const v = insertVertrag(db, s, p, zaehlerId, belegungId, given as Partial<Stromvertrag>);
      touch(db, p);
      return v;
    },

    async remove(projektId, vertragId) {
      await wait();
      const { s, db, p } = open(projektId);
      const v = vertragIn(db, projektId, vertragId);
      if (s.role === "kunde" && v.status === "unterschrieben") throw refuse(ONBOARDING_MESSAGES.vertragUnterschrieben);
      if (db.abrechnungen.some((a) => a.stromvertragId === vertragId)) throw refuse(ONBOARDING_MESSAGES.vertragAbgerechnet);
      db.stromvertraege = db.stromvertraege.filter((v) => v.id !== vertragId);
      audit(db, s, projektId, "stromvertrag", "loeschen", []);
      touch(db, p);
    },

    async update(projektId, vertragId, input) {
      await wait();
      const { s, db, p } = open(projektId);
      const current = vertragIn(db, projektId, vertragId);
      const parsed = datesToNull(parse(stromvertragInputSchema.partial(), input)) as Partial<Stromvertrag>;
      const changes: Partial<Stromvertrag> = Object.fromEntries(
        Object.entries(parsed).filter(([k, v]) => v !== undefined && v !== current[k as keyof Stromvertrag]),
      );
      const k = konditionenOf(p);
      const preiseAbweichend = changes.preiseAbweichend ?? current.preiseAbweichend;
      const zurueckZumStandard = current.preiseAbweichend && !preiseAbweichend;
      if (s.role === "kunde" && current.status === "unterschrieben" && changes.status !== undefined) {
        throw refuse(ONBOARDING_MESSAGES.vertragUnterschrieben);
      }
      if (!preiseAbweichend) assertPreiseGesperrt(changes, zurueckZumStandard ? standardPreise(k) : current);
      if (zurueckZumStandard) Object.assign(changes, standardPreise(k));

      const abschlagManuell = changes.abschlagManuell ?? (changes.monatlicherAbschlag !== undefined ? true : current.abschlagManuell);
      if (abschlagManuell !== current.abschlagManuell) changes.abschlagManuell = abschlagManuell;
      if (!abschlagManuell) {
        delete changes.monatlicherAbschlag;
        if (current.abschlagManuell || ABSCHLAG_FELDER.some((f) => f in changes)) {
          changes.monatlicherAbschlag = abschlagAus({ ...current, ...changes }, k.pvAnteilPrognose);
        }
      }
      if (Object.keys(changes).length === 0) return current;
      assertPeriod({ ...current, ...changes });
      Object.assign(current, changes);
      audit(db, s, projektId, "stromvertrag", "aendern", Object.keys(changes));
      touch(db, p);
      return current;
    },
  },

  konditionen: {
    async get(projektId) {
      await wait(100);
      return konditionenOf(open(projektId).p);
    },

    async save(projektId, input) {
      await wait();
      const { s, db, p } = open(projektId);
      const v: Partial<StandardKonditionenAdminInput> & StandardKonditionenInput = parse(
        s.role === "admin" ? standardKonditionenAdminSchema.partial({ pvAnteilPrognose: true }).strict() : standardKonditionenSchema.strict(),
        input,
      );
      p.preise = { ...p.preise, arbeitspreisPv: eurToCt(v.pvArbeitspreis), arbeitspreisReststrom: eurToCt(v.reststrompreis), grundgebuehr: v.grundgebuehr };
      if (v.pvAnteilPrognose !== undefined) p.pvAnteilPrognose = v.pvAnteilPrognose;
      audit(db, s, projektId, "projekt", "aendern", Object.keys(v));
      touch(db, p);
      return konditionenOf(p);
    },

    async uebernehmen(projektId) {
      await wait();
      const { s, db, p } = open(projektId);
      const k = konditionenOf(p);
      const ids = inProjekt(db, projektId);
      let aktualisiert = 0;
      for (const v of db.stromvertraege.filter((x) => ids.has(x.zaehlerId) && x.bis === null && !x.preiseAbweichend)) {
        const neu = { ...v, ...standardPreise(k) };
        if (!v.abschlagManuell) neu.monatlicherAbschlag = abschlagAus(neu, k.pvAnteilPrognose) ?? v.monatlicherAbschlag;
        const changes = (Object.keys(neu) as (keyof Stromvertrag)[]).filter((f) => neu[f] !== v[f]);
        if (changes.length === 0) continue;
        Object.assign(v, neu);
        audit(db, s, projektId, "stromvertrag", "aendern", changes);
        aktualisiert++;
      }
      touch(db, p);
      return { aktualisiert };
    },
  },

  netzdaten: {
    async get(projektId) {
      await wait(100);
      needAdmin();
      return open(projektId).p.netzdaten ?? NO_NETZDATEN;
    },

    async save(projektId, input) {
      await wait();
      const s = needAdmin();
      const { db, p } = open(projektId);
      p.netzdaten = parse(netzdatenSchema.strict(), input);
      audit(db, s, projektId, "projekt", "aendern", Object.keys(p.netzdaten));
      touch(db, p);
      return p.netzdaten;
    },
  },

  installation: {
    async get(projektId) {
      await wait(100);
      return open(projektId).p.installation ?? NO_INSTALLATION;
    },

    async save(projektId, input) {
      await wait();
      const { s, db, p } = open(projektId);
      const v = parse(installationKundeSchema, input);
      p.installation = { ...(p.installation ?? NO_INSTALLATION), termin: v.termin === "" ? null : v.termin, todos: v.todos };
      audit(db, s, projektId, "projekt", "aendern", ["installationTermin", "installationTodos"]);
      touch(db, p);
      return p.installation;
    },

    async melden(projektId) {
      await wait();
      const { s, db, p } = open(projektId);
      p.installation = { ...(p.installation ?? NO_INSTALLATION), gemeldetAt: new Date().toISOString() };
      audit(db, s, projektId, "projekt", "aendern", ["installationGemeldetAt"]);
      touch(db, p);
      return p.installation;
    },

    async setStatus(projektId, status) {
      await wait();
      const s = needAdmin();
      const { db, p } = open(projektId);
      if (!INSTALLATION_STATUS.includes(status)) throw refuse("Unbekannter Installationsstatus.");
      p.installation = { ...(p.installation ?? NO_INSTALLATION), status };
      audit(db, s, projektId, "projekt", "aendern", ["installationStatus"]);
      touch(db, p);
      return p.installation;
    },

    async setSendungsnummer(projektId, sendungsnummer) {
      await wait();
      const s = needAdmin();
      const { db, p } = open(projektId);
      p.installation = { ...(p.installation ?? NO_INSTALLATION), sendungsnummer: nullIfEmpty(parse(sendungsnummerSchema, sendungsnummer)) ?? null };
      audit(db, s, projektId, "projekt", "aendern", ["installationSendungsnummer"]);
      touch(db, p);
      return p.installation;
    },
  },
};
