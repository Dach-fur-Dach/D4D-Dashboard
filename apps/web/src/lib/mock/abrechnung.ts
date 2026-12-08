import {
  abrechnungslaufInputSchema,
  abrechnungsModell,
  abrechnungsnummer,
  abrechnungsnummerPraefix,
  abrechnungZaehlerInputSchema,
  baueAbrechnungspositionen,
  erstellbar,
  normalisiereZaehlernummer,
  summiereAbrechnung,
  uebersichtZeile,
  zaehlerNachNummer,
  zaehlerstandImportSchema,
  zaehlerstandInputSchema,
  type AbrechnungDetail,
  type AbrechnungKopf,
  type AbrechnungStatus,
  type AbrechnungZaehlerEingabe,
  type ErstellteAbrechnung,
  type Zaehlerstand,
} from "@d4d/shared";
import type { ZodType, ZodTypeDef } from "zod";
import type { Api } from "@/lib/api";
import { ABRECHNUNG_MESSAGES, ApiError } from "@/lib/api/errors";
import { uid } from "@/lib/utils";
import type { Session } from "@/lib/session";
import { needAdmin, wait } from "./access";
import type { MockDb, MockProjekt } from "./seed";
import { loadDb, saveDb } from "./store";

/*
 * The billing run against localStorage. Mirrors apps/api/src/services/abrechnungslauf.ts: positions are computed with
 * the shared baueAbrechnungspositionen, "erstellen" stores one invoice per position and locks the year's inputs.
 */

export interface MockAbrechnungslauf {
  id: string;
  projektId: string;
  jahr: number;
  status: AbrechnungStatus;
  autarkieProzent: number | null;
  notiz: string;
  todo: string;
}

export type MockAbrechnungEingabe = AbrechnungZaehlerEingabe & { abrechnungslaufId: string };
export type MockAbrechnung = ErstellteAbrechnung & { abrechnungslaufId: string };

function parse<T>(schema: ZodType<T, ZodTypeDef, unknown>, data: unknown): T {
  const parsed = schema.safeParse(data);
  if (parsed.success) return parsed.data;
  const issues = parsed.error.issues.map((i) => ({ path: i.path, message: i.message }));
  throw new ApiError("validation", issues[0]?.message ?? "Bitte prüfen Sie Ihre Eingaben.", issues);
}

const refuse = (message: string) => new ApiError("validation", message);
const gesperrt = (status: AbrechnungStatus) => status === "erstellt" || status === "verschickt";

function open(projektId: string) {
  const s = needAdmin();
  const db = loadDb();
  const p = db.projekte.find((x) => x.id === projektId);
  if (!p) throw new ApiError("notfound", "Projekt nicht gefunden.");
  return { s, db, p };
}

function audit(db: MockDb, s: Session, projektId: string, entitaet: "abrechnung" | "zaehlerstand", aktion: "anlegen" | "aendern" | "loeschen", changes: string[]) {
  db.audit.unshift({ id: uid("a"), projektId, at: new Date().toISOString(), actorEmail: s.email, actorRole: s.role, entitaet, aktion, changes });
}

const laufVon = (db: MockDb, projektId: string, jahr: number) => db.abrechnungslaeufe.find((l) => l.projektId === projektId && l.jahr === jahr);

function laufFuer(db: MockDb, s: Session, projektId: string, jahr: number): MockAbrechnungslauf {
  const vorhanden = laufVon(db, projektId, jahr);
  if (vorhanden) return vorhanden;
  const lauf: MockAbrechnungslauf = { id: uid("al"), projektId, jahr, status: "offen", autarkieProzent: null, notiz: "", todo: "" };
  db.abrechnungslaeufe.push(lauf);
  audit(db, s, projektId, "abrechnung", "anlegen", ["jahr"]);
  return lauf;
}

const vermieterName = (p: MockProjekt) => [p.basisdaten.kontakt.vorname, p.basisdaten.kontakt.nachname].filter(Boolean).join(" ") || null;

/** The mock's Projekte carry no name of their own; the street stands in, as the admin list labels them. */
const projektnameVon = (p: MockProjekt) => p.projektname ?? (p.basisdaten.objektadresse.strasse || null);

function kopfVon(db: MockDb, p: MockProjekt, jahr: number): AbrechnungKopf {
  const lauf = laufVon(db, p.id, jahr);
  return {
    projektId: p.id,
    kundeId: p.ownerUserId,
    projektname: projektnameVon(p),
    vermieter: vermieterName(p),
    jahr,
    status: lauf?.status ?? "offen",
    umsatzsteuer: p.steuer.umsatzsteuerpflichtig === true,
    notiz: lauf?.notiz ?? "",
  };
}

function positionenVon(db: MockDb, projektId: string, jahr: number) {
  const zaehler = db.zaehler.filter((z) => z.projektId === projektId);
  const ids = new Set(zaehler.map((z) => z.id));
  const lauf = laufVon(db, projektId, jahr);
  return baueAbrechnungspositionen({
    jahr,
    laufAutarkieProzent: lauf?.autarkieProzent ?? null,
    zaehler,
    vertraege: db.stromvertraege.filter((v) => ids.has(v.zaehlerId)),
    belegungen: db.belegungen,
    staende: db.zaehlerstaende.filter((st) => ids.has(st.zaehlerId)),
    eingaben: lauf ? db.abrechnungEingaben.filter((e) => e.abrechnungslaufId === lauf.id) : [],
  });
}

function detailVon(db: MockDb, p: MockProjekt, jahr: number): AbrechnungDetail {
  const lauf = laufVon(db, p.id, jahr);
  const zaehler = db.zaehler.filter((z) => z.projektId === p.id);
  const ids = new Set(zaehler.map((z) => z.id));
  const positionen = positionenVon(db, p.id, jahr);
  return {
    ...kopfVon(db, p, jahr),
    todo: lauf?.todo ?? "",
    autarkieProzent: lauf?.autarkieProzent ?? null,
    modell: abrechnungsModell(positionen),
    positionen,
    summe: summiereAbrechnung(positionen),
    zaehler: zaehler.filter((z) => z.mieterstrom).map(({ id, bezeichnung, zaehlernummerD4d, zaehlernummerAlt }) => ({ id, bezeichnung, zaehlernummerD4d, zaehlernummerAlt })),
    zaehlerstaende: db.zaehlerstaende.filter((st) => ids.has(st.zaehlerId)).sort((a, b) => a.datum.localeCompare(b.datum)),
    eingaben: lauf
      ? db.abrechnungEingaben.filter((e) => e.abrechnungslaufId === lauf.id).map(({ zaehlerId, autarkieProzent, abschlaegeAnzahl }) => ({ zaehlerId, autarkieProzent, abschlaegeAnzahl }))
      : [],
    erstellt: lauf
      ? db.abrechnungen
          .filter((a) => a.abrechnungslaufId === lauf.id)
          .map(({ id, abrechnungsnummer, stromvertragId, createdAt }) => ({ id, abrechnungsnummer, stromvertragId, createdAt }))
      : [],
  };
}

function assertZaehler(db: MockDb, projektId: string, zaehlerId: string) {
  if (!db.zaehler.some((z) => z.id === zaehlerId && z.projektId === projektId)) throw new ApiError("notfound", "Zähler nicht gefunden.");
}

function upsertStand(db: MockDb, stand: Omit<Zaehlerstand, "id">): Zaehlerstand {
  const vorhanden = db.zaehlerstaende.find((st) => st.zaehlerId === stand.zaehlerId && st.datum === stand.datum);
  if (vorhanden) return Object.assign(vorhanden, stand);
  const neu = { id: uid("zs"), ...stand };
  db.zaehlerstaende.push(neu);
  return neu;
}

function naechsteLaufnummer(db: MockDb, praefix: string): number {
  const nummern = db.abrechnungen.filter((a) => a.abrechnungsnummer.startsWith(praefix)).map((a) => Number(a.abrechnungsnummer.slice(-3)));
  return Math.max(0, ...nummern) + 1;
}

export const mockAbrechnung: Api["abrechnung"] = {
  async uebersicht(jahr) {
    await wait(150);
    needAdmin();
    const db = loadDb();
    return db.projekte.flatMap((p) => {
      const positionen = positionenVon(db, p.id, jahr);
      return positionen.length > 0 || laufVon(db, p.id, jahr) ? [uebersichtZeile(kopfVon(db, p, jahr), positionen)] : [];
    });
  },

  async detail(projektId, jahr) {
    await wait(120);
    const { db, p } = open(projektId);
    return detailVon(db, p, jahr);
  },

  async update(projektId, jahr, input) {
    await wait();
    const { s, db, p } = open(projektId);
    const v = parse(abrechnungslaufInputSchema, input);
    const lauf = laufFuer(db, s, projektId, jahr);
    if (v.autarkieProzent !== undefined && gesperrt(lauf.status)) throw refuse(ABRECHNUNG_MESSAGES.erstellt);
    if (v.status === "verschickt" && !gesperrt(lauf.status)) throw refuse(ABRECHNUNG_MESSAGES.nichtErstellt);
    if (v.status === "offen" && gesperrt(lauf.status)) throw refuse(ABRECHNUNG_MESSAGES.erstellt);
    Object.assign(lauf, Object.fromEntries(Object.entries(v).filter(([, value]) => value !== undefined)));
    audit(db, s, projektId, "abrechnung", "aendern", Object.keys(v));
    saveDb(db);
    return detailVon(db, p, jahr);
  },

  async setZaehler(projektId, jahr, zaehlerId, input) {
    await wait();
    const { s, db, p } = open(projektId);
    assertZaehler(db, projektId, zaehlerId);
    const v = parse(abrechnungZaehlerInputSchema, input);
    const lauf = laufFuer(db, s, projektId, jahr);
    if (gesperrt(lauf.status)) throw refuse(ABRECHNUNG_MESSAGES.erstellt);
    db.abrechnungEingaben = db.abrechnungEingaben.filter((e) => !(e.abrechnungslaufId === lauf.id && e.zaehlerId === zaehlerId));
    if (v.autarkieProzent !== null || v.abschlaegeAnzahl !== null) db.abrechnungEingaben.push({ abrechnungslaufId: lauf.id, zaehlerId, ...v });
    audit(db, s, projektId, "abrechnung", "aendern", ["zaehler", ...Object.keys(v)]);
    saveDb(db);
    return detailVon(db, p, jahr);
  },

  async erstellen(projektId, jahr) {
    await wait(400);
    const { s, db, p } = open(projektId);
    const lauf = laufFuer(db, s, projektId, jahr);
    const detail = detailVon(db, p, jahr);
    const grund = erstellbar(detail);
    if (grund) throw refuse(gesperrt(lauf.status) ? ABRECHNUNG_MESSAGES.erstellt : grund);
    const createdAt = new Date().toISOString();
    for (const pos of detail.positionen) {
      const praefix = abrechnungsnummerPraefix(jahr, detail.projektname, pos.zaehlernummer);
      if (!praefix) throw refuse(ABRECHNUNG_MESSAGES.nichtBereit);
      db.abrechnungen.push({
        id: uid("ar"),
        abrechnungslaufId: lauf.id,
        stromvertragId: pos.vertragId,
        abrechnungsnummer: abrechnungsnummer(praefix, naechsteLaufnummer(db, praefix)),
        createdAt,
      });
    }
    lauf.status = "erstellt";
    audit(db, s, projektId, "abrechnung", "anlegen", ["abrechnungen"]);
    saveDb(db);
    return detailVon(db, p, jahr);
  },

  async saveStand(projektId, input) {
    await wait();
    const { s, db } = open(projektId);
    const v = parse(zaehlerstandInputSchema, input);
    assertZaehler(db, projektId, v.zaehlerId);
    const stand = upsertStand(db, { ...v, quelle: "manuell" });
    audit(db, s, projektId, "zaehlerstand", "anlegen", ["datum", "stand"]);
    saveDb(db);
    return stand;
  },

  async importStaende(projektId, input) {
    await wait(300);
    const { s, db } = open(projektId);
    const { zeilen } = parse(zaehlerstandImportSchema, input);
    const byNummer = zaehlerNachNummer(
      db.zaehler.filter((x) => x.projektId === projektId).map((z) => ({ id: z.id, nummern: [z.zaehlernummerD4d, z.zaehlernummerAlt] })),
    );
    const gespeichert = new Set<string>();
    const nichtGefunden = new Set<string>();
    for (const zeile of zeilen) {
      const zaehlerId = byNummer.get(normalisiereZaehlernummer(zeile.zaehlernummer));
      if (!zaehlerId) {
        nichtGefunden.add(zeile.zaehlernummer);
        continue;
      }
      upsertStand(db, { zaehlerId, datum: zeile.datum, stand: zeile.stand, quelle: "import" });
      gespeichert.add(`${zaehlerId}|${zeile.datum}`);
    }
    if (gespeichert.size > 0) audit(db, s, projektId, "zaehlerstand", "anlegen", ["import"]);
    saveDb(db);
    return { gespeichert: gespeichert.size, nichtGefunden: [...nichtGefunden] };
  },

  async deleteStand(projektId, standId) {
    await wait();
    const { s, db } = open(projektId);
    const ids = new Set(db.zaehler.filter((z) => z.projektId === projektId).map((z) => z.id));
    if (!db.zaehlerstaende.some((st) => st.id === standId && ids.has(st.zaehlerId))) throw new ApiError("notfound", "Zählerstand nicht gefunden.");
    db.zaehlerstaende = db.zaehlerstaende.filter((st) => st.id !== standId);
    audit(db, s, projektId, "zaehlerstand", "loeschen", []);
    saveDb(db);
  },
};
