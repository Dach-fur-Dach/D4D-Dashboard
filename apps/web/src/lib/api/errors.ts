export type ApiErrorCode = "unauthorized" | "forbidden" | "notfound" | "validation" | "invalid_credentials" | "invalid_code";

export class ApiError extends Error {
  constructor(
    public code: ApiErrorCode,
    message: string,
    public issues?: { path: (string | number)[]; message: string }[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}
