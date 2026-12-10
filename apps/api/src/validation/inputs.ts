import {
  abrechnungslaufInputSchema,
  abrechnungZaehlerInputSchema,
  INSTALLATION_TODOS,
  MIN_PASSWORD_LENGTH,
  VERTRAGSSTATUS_BEI_ANLAGE,
  ZAEHLER_ART_VERMIETER,
  zaehlerstandImportSchema,
  zaehlerstandInputSchema,
} from "@d4d/shared";
import { z } from "zod";
import {
  installationStatus,
  messstellenbetreiberArt,
  serviceModell,
  strompreismodell,
  stromvertragStatus,
  userRole,
  vertragsstatus,
  zaehlerArt,
  zaehlerBauart,
} from "../db/schema";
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

/** The login page's first step and the code request: the email only. */
export const anmeldungEmailInput = z.object({ email }).strict();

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
  oekostrom: z.boolean().nullable().optional(),
  reststromAnbieter: optionalText(),
  reststromTarif: optionalText(),
  startdatum: isoDate.nullable().optional(),
  netzbetreiber: optionalText(),
  kundeNotiz: optionalText(2000),
  installationTermin: isoDate.nullable().optional(),
  installationTodos: z
    .array(z.enum(INSTALLATION_TODOS.map((t) => t.key) as [string, ...string[]]))
    .refine((t) => new Set(t).size === t.length, "Jeden Punkt nur einmal angeben")
    .optional(),
});

/** Contract and metering fields, the PV share and the installation status are set by D4D staff only. */
const projektAdminShape = projektKundeShape.extend({
  vertragsstatus: z.enum(vertragsstatus.enumValues).optional(),
  strompreismodell: z.enum(strompreismodell.enumValues).nullable().optional(),
  serviceModell: z.enum(serviceModell.enumValues).optional(),
  unterschriftAuftrag: z.boolean().optional(),
  messstellenbetreiber: z.enum(messstellenbetreiberArt.enumValues).nullable().optional(),
  gatewayTyp: optionalText(),
  gatewaySeriennummer: optionalText(),
  pvAnteilPrognose: z.number().min(0).max(1).nullable().optional(),
  installationStatus: z.enum(installationStatus.enumValues).nullable().optional(),
  installationSendungsnummer: optionalText(100),
});

export const projektKundeUpdateInput = nonEmpty(projektKundeShape);
export const projektAdminUpdateInput = nonEmpty(projektAdminShape);
export const projektCreateInput = projektAdminShape
  .extend({ vertragsstatus: z.enum(VERTRAGSSTATUS_BEI_ANLAGE).optional() })
  .strict()
  .refine((p) => Boolean(p.projektname || p.objektStrasse), { path: ["projektname"], message: "Projektname oder Straße angeben" });
/** A new landlord and their first building in one transaction, so a failed building leaves no Kunde behind. */
export const projektMitKundeCreateInput = z.object({ kunde: kundeCreateInput, projekt: projektCreateInput }).strict();
export type ProjektMitKundeCreateInput = z.infer<typeof projektMitKundeCreateInput>;
export type ProjektUpdateInput = z.infer<typeof projektAdminUpdateInput>;
export type ProjektCreateInput = z.infer<typeof projektCreateInput>;

/* ---------- wohnung ---------- */

export const wohnungInput = z.object({ bezeichnung: requiredText(100) }).strict();
export type WohnungInput = z.infer<typeof wohnungInput>;

/* ---------- zaehler ---------- */

const zaehlerShape = z.object({
  bezeichnung: requiredText(100),
  mieterstrom: z.boolean().optional(),
  art: z.enum(zaehlerArt.enumValues).nullable().optional(),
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
 * meter (bug #15). D4D staff set them. A landlord picks the kind among Wohnung, Allgemeinstrom and Wärmepumpe and the
 * Wohnung; the composite foreign key keeps the Wohnung inside the Projekt.
 */
const zaehlerKundeShape = zaehlerShape
  .omit({ zaehlernummerD4d: true, melo: true })
  .extend({ art: z.enum(ZAEHLER_ART_VERMIETER).nullable().optional() });
export const zaehlerAdminCreateInput = zaehlerShape.strict();
export const zaehlerAdminUpdateInput = nonEmpty(zaehlerShape.partial());
export const zaehlerKundeCreateInput = zaehlerKundeShape.strict();
export const zaehlerKundeUpdateInput = nonEmpty(zaehlerKundeShape.partial());
export type ZaehlerCreateInput = z.infer<typeof zaehlerAdminCreateInput>;
export type ZaehlerUpdateInput = z.infer<typeof zaehlerAdminUpdateInput>;

/* ---------- stromvertrag ---------- */

/** The tenant lives on the Belegung; a contract only points at it (null: the owner is the counterparty). */
const stromvertragShape = z.object({
  status: z.enum(stromvertragStatus.enumValues).optional(),
  serviceModell: z.enum(serviceModell.enumValues).optional(),
  von: isoDate.nullable().optional(),
  bis: isoDate.nullable().optional(),
  grundgebuehr: euro.nullable().optional(),
  pvArbeitspreis: eurPerKwh.nullable().optional(),
  reststrompreis: eurPerKwh.nullable().optional(),
  verbrauchGeschaetztKwh: z.number().int().min(0).max(1_000_000).nullable().optional(),
  monatlicherAbschlag: euro.nullable().optional(),
  abschlagManuell: z.boolean().optional(),
  preiseAbweichend: z.boolean().optional(),
});
/** Prices left out are copied from the Projekt's standard conditions. */
export const stromvertragCreateInput = stromvertragShape.extend({ zaehlerId: uuid, belegungId: uuid.nullable().optional() }).strict();
export const stromvertragUpdateInput = nonEmpty(stromvertragShape.partial());
/** The Service-Modell is an admin-only contract field (ARCHITECTURE.md Section 2). */
const stromvertragKundeShape = stromvertragShape.omit({ serviceModell: true });
export const stromvertragKundeCreateInput = stromvertragKundeShape.extend({ zaehlerId: uuid, belegungId: uuid.nullable().optional() }).strict();
export const stromvertragKundeUpdateInput = nonEmpty(stromvertragKundeShape.partial());
export type StromvertragCreateInput = z.infer<typeof stromvertragCreateInput>;
export type StromvertragUpdateInput = z.infer<typeof stromvertragUpdateInput>;

/* ---------- belegung ---------- */

/** An empty email means "not known"; it is stored as NULL like the other optional fields. */
const optionalEmail = z
  .union([z.literal(""), email])
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

const belegungShape = z.object({
  vorname: requiredText(100),
  nachname: requiredText(100),
  email: optionalEmail,
  rechnungsadresse: optionalText(300),
  von: isoDate,
});
export const belegungCreateInput = belegungShape.strict();
export const belegungUpdateInput = nonEmpty(belegungShape.partial());
export const belegungBeendenInput = z.object({ bis: isoDate }).strict();
/** The new tenant moves in after the old one moved out, so the two periods cannot overlap. */
export const mieterwechselInput = z
  .object({ bis: isoDate, neu: belegungCreateInput })
  .strict()
  .refine((v) => v.neu.von > v.bis, { path: ["neu", "von"], message: "Einzug muss nach dem Auszug liegen" });
export type BelegungCreateInput = z.infer<typeof belegungCreateInput>;
export type BelegungUpdateInput = z.infer<typeof belegungUpdateInput>;
export type BelegungBeendenInput = z.infer<typeof belegungBeendenInput>;
export type MieterwechselInput = z.infer<typeof mieterwechselInput>;

/** "D4D benachrichtigen" carries nothing: the time is the server's. */
export const installationMeldenInput = z.object({}).strict();
export const konditionenUebernehmenInput = z.object({}).strict();
export const abrechnungErstellenInput = z.object({}).strict();

/** Query of GET /admin/audit next to limit and cursor, which pageRequestOf() reads. */
export const auditListQuery = z.object({ actorRole: z.enum(userRole.enumValues).optional() });

/* ---------- Abrechnung (admin only) ---------- */

/** The billing year in the path, as in /admin/abrechnung/2026. */
export const abrechnungsJahr = z.coerce.number().int().min(2000).max(2100);
export const abrechnungUebersichtQuery = z.object({ jahr: abrechnungsJahr }).strict();
export const abrechnungslaufInput = nonEmpty(abrechnungslaufInputSchema);
export const abrechnungZaehlerInput = abrechnungZaehlerInputSchema;
export const zaehlerstandCreateInput = zaehlerstandInputSchema.extend({ zaehlerId: uuid });
export const zaehlerstandImportInput = zaehlerstandImportSchema;
