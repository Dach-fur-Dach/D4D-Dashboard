import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { routePattern } from "./logger";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

export const unauthorized = () => new HttpError(401, "unauthorized");
export const forbidden = () => new HttpError(403, "forbidden");
/** Also used when a row exists but belongs to someone else, so ids cannot be probed. */
export const notFound = () => new HttpError(404, "not_found");
export const conflict = (code = "conflict") => new HttpError(409, code);

/** Drizzle wraps pg errors, so the SQLSTATE can sit on the error or on its cause. */
function postgresError(err: unknown): { code: string; constraint?: string } | null {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) {
      return { code, constraint: (e as { constraint?: string }).constraint };
    }
  }
  return null;
}

function clientErrorStatus(err: unknown): number | null {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === "number" && status >= 400 && status < 500 ? status : null;
}

type ErrorResponse = { status: number; body: { error: string } & Record<string, unknown> };

/** The client-facing answer for a known error, or null for an unexpected one. Shared by the REST error handler and the MCP tools. */
export function errorResponse(err: unknown): ErrorResponse | null {
  if (err instanceof HttpError) return { status: err.status, body: { error: err.code } };
  if (err instanceof ZodError) {
    return { status: 400, body: { error: "validation", issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) } };
  }
  const pgError = postgresError(err);
  // Unique violations get no details: they would reveal that a row exists (security review M4).
  if (pgError?.code === "23505") return { status: 409, body: { error: "conflict" } };
  if (pgError?.code === "23503") return { status: 409, body: { error: "in_use" } };
  if (pgError && ["23502", "23514", "23P01", "22P02", "22003", "22007", "22008"].includes(pgError.code)) {
    return { status: 400, body: { error: "invalid", constraint: pgError.constraint } };
  }
  const status = clientErrorStatus(err);
  return status ? { status, body: { error: "bad_request" } } : null;
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const known = errorResponse(err);
  if (known) {
    res.status(known.status).json(known.body);
    return;
  }
  // Only the error name: Drizzle puts query parameters, which can be personal data, into the message.
  req.log.error({ method: req.method, route: routePattern(req), errName: err instanceof Error ? err.name : "unknown" }, "unhandled error");
  res.status(500).json({ error: "internal" });
};
