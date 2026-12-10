import { z } from "zod";
import { LOG_LEVELS } from "./http/logger";

const envSchema = z
  .object({
    /** No default: an unset NODE_ENV must not quietly count as development. */
    NODE_ENV: z.enum(["development", "test", "production"]),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.string().min(1),
    WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
    /** New Supabase projects sign access tokens with asymmetric keys published at this URL. */
    SUPABASE_JWKS_URL: z.string().url().optional(),
    /** Legacy Supabase projects sign with a shared HS256 secret. Local development uses one too. */
    SUPABASE_JWT_SECRET: z.string().min(32).optional(),
    SUPABASE_JWT_ISSUER: z.string().url().optional(),
    /** Invitations need all three. Project URL, e.g. https://<project-ref>.supabase.co */
    SUPABASE_URL: z.string().url().optional(),
    /** Server only: calls the Supabase Auth admin API. A secret, never logged or sent to the web. */
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
    /** Public URL of the web app. The invitation email points at WEB_URL/login. */
    WEB_URL: z.string().url().optional(),
    DEMO_LOGINS: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /** Kill switch for the Claude connection at /api/v1/mcp (docs/MCP.md). Off unless set. */
    MCP_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /** Number of reverse proxies in front of the API, so rate limiting sees the real client IP. Must match the real hop count, or clients can spoof their IP with X-Forwarded-For. */
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    /** Rate limits: token buckets per client, see docs/API.md Section 4. Each API process counts on its own. */
    RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
    RATE_LIMIT_API_MAX: z.coerce.number().int().positive().default(300),
    RATE_LIMIT_DOCS_MAX: z.coerce.number().int().positive().default(600),
    /** Account linking and demo login: slower refill, because they probe emails or mint tokens. */
    RATE_LIMIT_STRICT_WINDOW_SECONDS: z.coerce.number().int().positive().default(900),
    RATE_LIMIT_STRICT_MAX: z.coerce.number().int().positive().default(30),
    /** Clients tracked per policy before the least recently used one is dropped. Bounds memory. */
    RATE_LIMIT_MAX_KEYS: z.coerce.number().int().positive().default(10_000),
    /** "Fehler melden" mails through Resend. All three unset: the route answers 503. */
    RESEND_API_KEY: z.string().min(1).optional(),
    BUG_REPORT_TO: z.string().email().optional(),
    /** A sender on a domain verified in Resend, e.g. "D4D Portal <portal@example.de>". */
    BUG_REPORT_FROM: z.string().min(3).optional(),
    /** Unset: silent in tests, info everywhere else. */
    LOG_LEVEL: z.enum(LOG_LEVELS).optional(),
  })
  .refine((e) => Boolean(e.SUPABASE_JWKS_URL) !== Boolean(e.SUPABASE_JWT_SECRET), {
    message: "Set exactly one of SUPABASE_JWKS_URL or SUPABASE_JWT_SECRET",
  })
  // Fails closed: demo logins sign admin tokens, so they run only where NODE_ENV says development or test.
  .refine((e) => !e.DEMO_LOGINS || e.NODE_ENV !== "production", {
    message: "DEMO_LOGINS must be false in production",
  })
  .refine((e) => e.NODE_ENV !== "production" || Boolean(e.SUPABASE_JWT_ISSUER), {
    message: "SUPABASE_JWT_ISSUER is required in production",
  })
  .refine((e) => !e.DEMO_LOGINS || Boolean(e.SUPABASE_JWT_SECRET), {
    message: "DEMO_LOGINS needs SUPABASE_JWT_SECRET: demo tokens are signed locally",
  })
  .transform((e) => ({ ...e, LOG_LEVEL: e.LOG_LEVEL ?? (e.NODE_ENV === "test" ? "silent" : "info") }));

export type Config = z.output<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return envSchema.parse(env);
}
