import type { messstellenbetreiberArt, serviceModell, strompreismodell, vertragsstatus, zaehlerArt, zaehlerBauart } from "../schema";

type EnumOf<T extends { enumValues: readonly string[] }> = T["enumValues"][number];

/**
 * Sheet spellings (lower case) to enum values. Labels without a sensible match, such as Garten, Ladestation,
 * Heizschwert or Sonstiges, are left out on purpose: those meters are imported with art NULL and fixed in the dashboard.
 */
export const ZAEHLER_ART: Readonly<Record<string, EnumOf<typeof zaehlerArt>>> = {
  unterzaehler: "unterzaehler",
  wohnung: "unterzaehler",
  allgemeinstrom: "allgemeinstrom",
  "allgemeinstrom (hauptzähler)": "allgemeinstrom",
  "allgemeinstrom (hausstrom)": "allgemeinstrom",
  "allgemeinstrom garage": "allgemeinstrom",
  pv_erzeugung: "pv_erzeugung",
  "pv-erzeugung": "pv_erzeugung",
  "pv-zähler": "pv_erzeugung",
  "pv-zähler (zweirichtung)": "pv_erzeugung",
  "pv-zähler (virtuell)": "pv_erzeugung",
  "pv smart meter": "pv_erzeugung",
  summenzaehler: "summenzaehler",
  "summenzähler": "summenzaehler",
  "summenzähler (virtuell)": "summenzaehler",
  waermepumpe: "waermepumpe",
  "wärmepumpe": "waermepumpe",
};

/** Device descriptions like "Smart Meter · Lobaro" are not a Bauart and stay NULL. */
export const ZAEHLER_BAUART: Readonly<Record<string, EnumOf<typeof zaehlerBauart>>> = {
  ehz: "ehz",
  drei_punkt: "drei_punkt",
  "3-punkt": "drei_punkt",
};

export const STROMPREISMODELL: Readonly<Record<string, EnumOf<typeof strompreismodell>>> = {
  mischpreis: "mischpreis",
  ggv: "ggv",
  pv_reststrom: "pv_reststrom",
  "pv + reststrom": "pv_reststrom",
};

export const SERVICE_MODELL: Readonly<Record<string, EnumOf<typeof serviceModell>>> = {
  standard: "standard",
  premium: "premium",
};

export const VERTRAGSSTATUS: Readonly<Record<string, EnumOf<typeof vertragsstatus>>> = {
  beauftragung: "beauftragung",
  kickoff: "kickoff",
  mieterstromvertraege: "mieterstromvertraege",
  installation: "installation",
  kundenportal: "kundenportal",
  jahresabrechnung: "jahresabrechnung",
};

/** The sheet often names the operator company instead of the kind; only the kind is stored. */
export const MESSSTELLENBETREIBER: Readonly<Record<string, EnumOf<typeof messstellenbetreiberArt>>> = {
  gmsb: "gmsb",
  wmsb: "wmsb",
};
