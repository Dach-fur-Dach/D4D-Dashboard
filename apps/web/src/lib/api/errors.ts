export type ApiErrorCode = "unauthorized" | "forbidden" | "notfound" | "validation" | "invalid_credentials" | "invalid_code";

export const PROJEKT_IN_USE_MESSAGE = "Das Projekt hat noch Mieter mit Stromvertrag. Entfernen Sie zuerst die Mieter, dann können Sie das Projekt löschen.";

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
