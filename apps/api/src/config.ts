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
    DEMO_LOGINS: z
      .enum(["true", "false"])
      .default("false")
      .transform((v) => v === "true"),
    /** Number of reverse proxies in front of the API, so rate limiting sees the real client IP. */
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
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
