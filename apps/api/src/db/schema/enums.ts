import { pgEnum } from "drizzle-orm/pg-core";

export const userRole = pgEnum("user_role", ["kunde", "admin"]);

/** Declaration order matters: Postgres compares enum values by it, so "kundenportal or later" is a plain >=. */
export const vertragsstatus = pgEnum("vertragsstatus", [
  "beauftragung",
  "kickoff",
  "mieterstromvertraege",
  "installation",
  "kundenportal",
  "jahresabrechnung",
]);

export const strompreismodell = pgEnum("strompreismodell", ["mischpreis", "pv_reststrom", "ggv"]);
export const serviceModell = pgEnum("service_modell", ["standard", "premium"]);
export const messstellenbetreiberArt = pgEnum("messstellenbetreiber_art", ["gmsb", "wmsb"]);

export const zaehlerArt = pgEnum("zaehler_art", [
  "unterzaehler",
  "allgemeinstrom",
  "waermepumpe",
  "pv_erzeugung",
  "summenzaehler",
]);
export const zaehlerBauart = pgEnum("zaehler_bauart", ["ehz", "drei_punkt"]);

export const auditEntitaet = pgEnum("audit_entitaet", ["kunde", "projekt", "wohnung", "zaehler", "stromvertrag", "anmeldung"]);
export const auditAktion = pgEnum("audit_aktion", ["anlegen", "aendern", "loeschen", "anmelden"]);
