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
export const zaehlerBauart = pgEnum("zaehler_bauart", ["ehz", "drei_punkt", "hutschiene"]);

/** Order follows the contract's life, so "unterschrieben or later" stays a plain >= if a status is added at the end. */
export const stromvertragStatus = pgEnum("stromvertrag_status", ["nicht_erstellt", "wartet_auf_unterschrift", "unterschrieben"]);

/** Onboarding step 4, set by D4D staff only. Null until the hardware is on its way. */
export const installationStatus = pgEnum("installation_status", [
  "hardware_verschickt",
  "installation_vor_ort",
  "pruefung",
  "abgeschlossen",
]);

export const auditEntitaet = pgEnum("audit_entitaet", [
  "kunde",
  "projekt",
  "wohnung",
  "zaehler",
  "stromvertrag",
  "anmeldung",
  "belegung",
  "zaehlerstand",
  "abrechnung",
]);
export const auditAktion = pgEnum("audit_aktion", ["anlegen", "aendern", "loeschen", "anmelden"]);
/** Where a change was made: the portal (web pages and REST API) or the Claude connection (MCP). */
export const auditSource = pgEnum("audit_source", ["web", "claude"]);

/** A Projekt's billing year. "erstellt" is set only when the invoices are written; order follows the work. */
export const abrechnungStatus = pgEnum("abrechnung_status", ["offen", "in_bearbeitung", "erstellt", "verschickt"]);
export const zaehlerstandQuelle = pgEnum("zaehlerstand_quelle", ["manuell", "import"]);
