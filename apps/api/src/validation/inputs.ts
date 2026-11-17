import { z } from "zod";
import { messstellenbetreiberArt, serviceModell, strompreismodell, vertragsstatus, zaehlerArt, zaehlerBauart } from "../db/schema";
import { email, euro, eurPerKwh, isoDate, nonEmpty, optionalText, plz, requiredText, uuid } from "./fields";

/* ---------- kunde ---------- */

const kundeShape = z.object({
  vorname: requiredText(100),
  nachname: requiredText(100),
  email,
  firma: optionalText(200),
  telefon: optionalText(50),
  rechnungsStrasse: optionalText(),
  rechnungsHausnummer: optionalText(20),
  rechnungsPlz: plz.nullable().optional(),
  rechnungsOrt: optionalText(),
  umsatzsteuerpflichtig: z.boolean().nullable().optional(),
  ustId: optionalText(20),
});
export const kundeCreateInput = kundeShape.strict();
export const kundeAdminUpdateInput = nonEmpty(kundeShape.partial());
/** No email: it is unique across all landlords, so a 409 would confirm another landlord's address. Admins change it. */
export const kundeSelfUpdateInput = nonEmpty(kundeShape.omit({ email: true }).partial());
export type KundeCreateInput = z.infer<typeof kundeCreateInput>;
export type KundeUpdateInput = z.infer<typeof kundeAdminUpdateInput>;

/* ---------- projekt ---------- */

/** What a landlord may change on their own building. */
const projektKundeShape = z.object({
  projektname: optionalText(),
  objektStrasse: optionalText(),
  objektHausnummer: optionalText(20),
  objektPlz: plz.nullable().optional(),
  objektOrt: optionalText(),
  grundgebuehrDefault: euro.nullable().optional(),
  pvArbeitspreisDefault: eurPerKwh.nullable().optional(),
  reststrompreisDefault: eurPerKwh.nullable().optional(),
  abschlagDefault: euro.nullable().optional(),
  oekostrom: z.boolean().nullable().optional(),
  reststromAnbieter: optionalText(),
  reststromTarif: optionalText(),
  startdatum: isoDate.nullable().optional(),
  netzbetreiber: optionalText(),
  kundeNotiz: optionalText(2000),
});

/** Contract and metering fields are set by D4D staff only. */
const projektAdminShape = projektKundeShape.extend({
  vertragsstatus: z.enum(vertragsstatus.enumValues).optional(),
  strompreismodell: z.enum(strompreismodell.enumValues).nullable().optional(),
  serviceModell: z.enum(serviceModell.enumValues).optional(),
  unterschriftAuftrag: z.boolean().optional(),
  messstellenbetreiber: z.enum(messstellenbetreiberArt.enumValues).nullable().optional(),
  gatewayTyp: optionalText(),
  gatewaySeriennummer: optionalText(),
});

export const projektKundeUpdateInput = nonEmpty(projektKundeShape);
export const projektAdminUpdateInput = nonEmpty(projektAdminShape);
export const projektCreateInput = projektAdminShape.strict();
export type ProjektUpdateInput = z.infer<typeof projektAdminUpdateInput>;
export type ProjektCreateInput = z.infer<typeof projektCreateInput>;

export const projektInternInput = nonEmpty(
  z.object({
    interneNotiz: optionalText(4000),
    anzahlZaehler: z.number().int().min(0).max(10_000).nullable().optional(),
    jaehrlicheGebuehr: euro.nullable().optional(),
    einmaligeGebuehr: euro.nullable().optional(),
  }),
);
export type ProjektInternInput = z.infer<typeof projektInternInput>;

/* ---------- wohnung ---------- */

export const wohnungInput = z.object({ bezeichnung: requiredText(100) }).strict();
export type WohnungInput = z.infer<typeof wohnungInput>;

/* ---------- zaehler ---------- */

const zaehlerShape = z.object({
  art: z.enum(zaehlerArt.enumValues),
  wohnungId: uuid.nullable().optional(),
  bauart: z.enum(zaehlerBauart.enumValues).nullable().optional(),
  zaehlernummerAlt: optionalText(50),
  zaehlernummerD4d: optionalText(50),
  einbaudatum: isoDate.nullable().optional(),
  lageZaehlerschrank: optionalText(),
  melo: optionalText(33),
  malo: optionalText(11),
});
export const zaehlerCreateInput = zaehlerShape.strict();
export const zaehlerUpdateInput = nonEmpty(zaehlerShape.partial());
export type ZaehlerCreateInput = z.infer<typeof zaehlerCreateInput>;
export type ZaehlerUpdateInput = z.infer<typeof zaehlerUpdateInput>;

/* ---------- stromvertrag ---------- */

const stromvertragShape = z.object({
  vorname: requiredText(100),
  nachname: requiredText(100),
  rechnungsadresse: optionalText(300),
  serviceModell: z.enum(serviceModell.enumValues).optional(),
  startdatum: isoDate.nullable().optional(),
  enddatum: isoDate.nullable().optional(),
  grundgebuehr: euro.nullable().optional(),
  pvArbeitspreis: eurPerKwh.nullable().optional(),
  reststrompreis: eurPerKwh.nullable().optional(),
  monatlicherAbschlag: euro.nullable().optional(),
});
/** Prices left out are copied from the Projekt defaults. */
export const stromvertragCreateInput = stromvertragShape.extend({ wohnungId: uuid }).strict();
export const stromvertragUpdateInput = nonEmpty(stromvertragShape.partial());
export type StromvertragCreateInput = z.infer<typeof stromvertragCreateInput>;
export type StromvertragUpdateInput = z.infer<typeof stromvertragUpdateInput>;

/* ---------- einladung ---------- */

export const einladungCreateInput = z
  .object({
    /** Defaults to the Kunde's contact email. */
    email: email.optional(),
    projektId: uuid.optional(),
  })
  .strict();
export type EinladungCreateInput = z.infer<typeof einladungCreateInput>;

/** base64url of 32 random bytes. Anything else cannot be a token we issued. */
export const einladungToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
