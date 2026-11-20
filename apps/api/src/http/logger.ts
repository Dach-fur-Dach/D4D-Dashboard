import type { Request } from "express";
import { pino, type DestinationStream, type Logger } from "pino";

export type { Logger };

export const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- Express request typing is only extendable through declaration merging into its global namespace.
  namespace Express {
    interface Request {
      /** Child logger carrying this request's reqId. Set by requestLog(), the first middleware. */
      log: Logger;
    }
  }
}

/**
 * Second line of defense: log calls pick their fields explicitly and never pass whole requests,
 * but if someone does, these keys are censored. Wildcards match one level deep only.
 */
const REDACT_PATHS = [
  "headers.authorization",
  "headers.cookie",
  "req.headers.authorization",
  "req.headers.cookie",
  // Drizzle puts query parameters into error messages, and stacks repeat the message.
  "err.message",
  "err.stack",
  ...["authorization", "cookie", "token", "password", "email", "name", "vorname", "nachname", "telefon", "phone"].flatMap(
    (key) => [key, `*.${key}`],
  ),
];

export function createLogger(level: LogLevel, destination?: DestinationStream): Logger {
  return pino(
    {
      level,
      base: undefined,
      formatters: { level: (label) => ({ level: label }) },
      redact: { paths: REDACT_PATHS, censor: "[redacted]" },
    },
    destination,
  );
}

/** The route pattern, never the concrete path: ids and tokens can travel in the URL. */
export function routePattern(req: Request): string {
  const path = (req.route as { path?: string } | undefined)?.path;
  return path ? `${req.baseUrl}${path}` : "(unmatched)";
}
