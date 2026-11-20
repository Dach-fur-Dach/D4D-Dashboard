import path from "node:path";
import type { NextConfig } from "next";

// Only the Docker image sets NEXT_OUTPUT=standalone, so the Vercel build stays as it was.
const standalone = process.env.NEXT_OUTPUT === "standalone";
const dev = process.env.NODE_ENV !== "production";

/** Origins the browser may call: the Express API and Supabase Auth (HTTPS and its realtime websocket). */
function connectSources(): string[] {
  // Same fallback as apps/web/src/lib/api/http.ts. A relative API URL is same-origin and covered by 'self'.
  const sources = ["'self'"];
  const api = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
  if (URL.canParse(api)) sources.push(new URL(api).origin);
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabase) {
    const { host, origin } = new URL(supabase);
    sources.push(origin, `wss://${host}`);
  }
  return sources;
}

/**
 * 'unsafe-inline' for scripts because the App Router inlines its bootstrap scripts and a nonce would make every page
 * dynamic; 'unsafe-eval' only in development for React's dev tooling. data: images carry the TOTP QR code.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src ${connectSources().join(" ")}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const config: NextConfig = {
  transpilePackages: ["@d4d/shared"],
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  ...(standalone && {
    output: "standalone",
    outputFileTracingRoot: path.join(__dirname, "../.."),
  }),
};

export default config;
