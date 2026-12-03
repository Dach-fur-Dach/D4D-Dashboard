/* The API stores EUR per kWh; people read and type ct per kWh. Rounding keeps float noise out of both directions. */
export const centFromEur = (eur: number) => Math.round(eur * 10_000) / 100;
export const eurFromCent = (ct: number) => Math.round(ct * 100) / 10_000;

export const prozentFromAnteil = (anteil: number) => Math.round(anteil * 1000) / 10;
export const anteilFromProzent = (prozent: number) => Math.round(prozent * 10) / 1000;
