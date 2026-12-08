export type ApiErrorCode = "unauthorized" | "forbidden" | "notfound" | "validation" | "invalid_credentials" | "invalid_code";

/** Field messages of "Projekt anlegen", shared by the mock and the HTTP client. */
export const PROJEKT_ANLEGEN_MESSAGES = {
  doppelt: "Für diesen Vermieter gibt es schon ein Projekt an dieser Adresse.",
  emailVergeben: "Diese E-Mail-Adresse ist schon vergeben. Wählen Sie den Vermieter unter „Bestehender Vermieter“.",
} as const;

export const PROJEKT_IN_USE_MESSAGE = "Das Projekt hat noch Mieter mit Stromvertrag. Entfernen Sie zuerst die Mieter, dann können Sie das Projekt löschen.";

/** German messages for the onboarding rules, shared by the mock and the HTTP client so both modes say the same. */
export const ONBOARDING_MESSAGES = {
  preiseGesperrt: "Die Preise dieses Vertrags sind die Standardkonditionen. Markieren Sie die Preise als abweichend, um sie zu ändern.",
  mieterVorhanden: "Für diesen Zähler ist bereits ein Mieter eingetragen. Nutzen Sie den Mieterwechsel.",
  keinMieter: "Für diesen Zähler ist kein Mieter eingetragen.",
  bereitsBeendet: "Dieses Mietverhältnis ist bereits beendet.",
  anonymisiert: "Die Daten dieses Mieters wurden anonymisiert und können nicht mehr geändert werden.",
  vertragLaeuft: "Für diesen Zähler läuft bereits ein Vertrag.",
  zaehlerInUse: "Der Zähler hat Mieter oder Verträge und kann deshalb nicht gelöscht werden.",
  vertragAbgerechnet: "Für diesen Vertrag sind bereits Abrechnungen geschrieben. Er kann nicht gelöscht werden.",
  vertragUnterschrieben: "Einen unterschriebenen Vertrag kann nur Dach für Dach zurücksetzen oder löschen. Bitte wenden Sie sich an uns.",
  zeitraum: "Das Enddatum muss nach dem Beginn liegen. Bitte tragen Sie zuerst den Beginn ein.",
  ueberschneidung: "Der Zeitraum überschneidet sich mit einem anderen Eintrag dieses Zählers.",
} as const;

/** German messages for the billing run, shared by the mock and the HTTP client. */
export const ABRECHNUNG_MESSAGES = {
  erstellt: "Die Abrechnungen sind bereits erstellt. Setzen Sie den Status auf „In Bearbeitung“, um etwas zu ändern.",
  nichtErstellt: "„Verschickt“ ist erst möglich, wenn die Abrechnungen erstellt sind.",
  nichtBereit: "Die Abrechnungen können noch nicht erstellt werden. Bitte klären Sie zuerst die offenen Punkte.",
} as const;

export class ApiError extends Error {
  constructor(
    public code: ApiErrorCode,
    message: string,
    public issues?: { path: (string | number)[]; message: string }[],
    /** HTTP status from the API; unset in mock mode. */
    public status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
