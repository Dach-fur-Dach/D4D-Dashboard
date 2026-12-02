import { MIN_PASSWORD_LENGTH } from "@d4d/shared";
import { z } from "zod";
import { messstellenbetreiberArt, serviceModell, strompreismodell, userRole, vertragsstatus, zaehlerArt, zaehlerBauart } from "../db/schema";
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
/** The invitation goes to the Kunde's stored email; the body carries nothing, so an admin cannot redirect it. */
export const einladungInput = z.object({}).strict();

/* ---------- konto ---------- */

/** Supabase hashes passwords with bcrypt, which reads at most 72 bytes. */
const MAX_PASSWORD_LENGTH = 72;

export const passwortAenderungInput = z
  .object({
    aktuellesPasswort: z.string().min(1).max(MAX_PASSWORD_LENGTH),
    neuesPasswort: z.string().min(MIN_PASSWORD_LENGTH, `Mindestens ${MIN_PASSWORD_LENGTH} Zeichen`).max(MAX_PASSWORD_LENGTH),
  })
  .strict()
  .refine((v) => v.neuesPasswort !== v.aktuellesPasswort, {
    path: ["neuesPasswort"],
    message: "Das neue Passwort muss sich vom bisherigen unterscheiden.",
  });
export type PasswortAenderungInput = z.infer<typeof passwortAenderungInput>;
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
/**
 * No D4D Zählernummer and no MeLo: both are unique across all landlords, so a 409 would confirm another landlord's
 * meter (bug #15). D4D staff set them.
 */
const zaehlerKundeShape = zaehlerShape.omit({ zaehlernummerD4d: true, melo: true });
export const zaehlerAdminCreateInput = zaehlerShape.strict();
export const zaehlerAdminUpdateInput = nonEmpty(zaehlerShape.partial());
export const zaehlerKundeCreateInput = zaehlerKundeShape.strict();
export const zaehlerKundeUpdateInput = nonEmpty(zaehlerKundeShape.partial());
export type ZaehlerCreateInput = z.infer<typeof zaehlerAdminCreateInput>;
export type ZaehlerUpdateInput = z.infer<typeof zaehlerAdminUpdateInput>;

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

/** Query of GET /admin/audit next to limit and cursor, which pageRequestOf() reads. */
export const auditListQuery = z.object({ actorRole: z.enum(userRole.enumValues).optional() });
