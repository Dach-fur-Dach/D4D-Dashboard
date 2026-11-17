import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTPayload } from "jose";
import { z } from "zod";
import type { Config } from "../config";

/** What the API takes from a Supabase access token. The role is never read from it: it lives in the profile table. */
export interface TokenClaims {
  userId: string;
  email: string | null;
  /** True only when Supabase marks the email as confirmed (user_metadata.email_verified). */
  emailVerified: boolean;
  /** True when the session passed a second factor (Supabase MFA). */
  aal2: boolean;
}

export type VerifyToken = (token: string) => Promise<TokenClaims>;

const SUPABASE_AUDIENCE = "authenticated";

const claimsSchema = z.object({
  sub: z.string().uuid(),
  email: z.string().email().optional(),
  user_metadata: z.object({ email_verified: z.boolean().optional() }).optional(),
  aal: z.enum(["aal1", "aal2"]).default("aal1"),
});

function toClaims(payload: JWTPayload): TokenClaims {
  const c = claimsSchema.parse(payload);
  return {
    userId: c.sub,
    email: c.email?.toLowerCase() ?? null,
    emailVerified: c.user_metadata?.email_verified === true,
    aal2: c.aal === "aal2",
  };
}

export function createTokenVerifier(config: Config): VerifyToken {
  // jose checks exp only when present, so a token without one would never expire.
  const options = { audience: SUPABASE_AUDIENCE, issuer: config.SUPABASE_JWT_ISSUER, requiredClaims: ["exp", "sub"] };
  if (config.SUPABASE_JWKS_URL) {
    const jwks = createRemoteJWKSet(new URL(config.SUPABASE_JWKS_URL));
    return async (token) => toClaims((await jwtVerify(token, jwks, { ...options, algorithms: ["ES256", "RS256"] })).payload);
  }
  const secret = new TextEncoder().encode(config.SUPABASE_JWT_SECRET);
  return async (token) => toClaims((await jwtVerify(token, secret, { ...options, algorithms: ["HS256"] })).payload);
}

/** Signs a token shaped like a Supabase access token. Only for demo logins and tests, never with a production secret. */
export async function signLocalToken(
  config: Config,
  claims: { userId: string; email: string; aal2: boolean; emailVerified?: boolean },
  ttlSeconds = 3600,
): Promise<string> {
  if (!config.SUPABASE_JWT_SECRET) throw new Error("signLocalToken needs SUPABASE_JWT_SECRET");
  const jwt = new SignJWT({
    email: claims.email,
    aal: claims.aal2 ? "aal2" : "aal1",
    role: "authenticated",
    user_metadata: { email_verified: claims.emailVerified ?? true },
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.userId)
    .setAudience(SUPABASE_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`);
  if (config.SUPABASE_JWT_ISSUER) jwt.setIssuer(config.SUPABASE_JWT_ISSUER);
  return jwt.sign(new TextEncoder().encode(config.SUPABASE_JWT_SECRET));
}
