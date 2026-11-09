import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { createMiddleware } from "hono/factory";
import { toKundeView, type Projekt, type Role } from "@d4d/shared";

/**
 * SKELETON. Fixes the middleware order and the authorization shape from the architecture plan.
 * Not wired to the frontend yet, and NOT secure: there is no real session and no database. The target is Express verifying Supabase JWTs (docs/DECISIONS.md 2026-11-09).
 * `devSession` below exists only so the guards can be exercised, and it refuses to run in production.
 *
 * Planned order, identical on every route:
 *   1 CORS  2 logging  3 session  4 requireRole  5 ownership  6 validation (Zod)  7 handler
 */

type Session = { userId: string; role: Role; mfa: boolean };
type Env = { Variables: { session: Session } };

const app = new Hono<Env>();

// 1. CORS (credentialed: explicit origin, never "*")
app.use(
  "*",
  cors({
    origin: (origin) => (origin === (process.env.WEB_ORIGIN ?? "http://localhost:3000") ? origin : null),
    credentials: true,
  }),
);

// 2. Request logging (no personal data in logs: method, path, status only)
app.use("*", logger());

app.get("/health", (c) => c.json({ ok: true }));

/* ---------- 3. session ---------- */

// TODO(Supabase Auth): replace with verification of the Supabase JWT.
const devSession = createMiddleware<Env>(async (c, next) => {
  if (process.env.NODE_ENV === "production") return c.json({ error: "unauthorized" }, 401);
  const userId = c.req.header("x-dev-user");
  const role = c.req.header("x-dev-role") as Role | undefined;
  if (!userId || (role !== "kunde" && role !== "admin")) return c.json({ error: "unauthorized" }, 401);
  c.set("session", { userId, role, mfa: c.req.header("x-dev-mfa") === "1" });
  await next();
});

/* ---------- 4 + 5. authorization ---------- */

/** Rejects before any DB access. Admin additionally needs a 2FA-verified session. */
export const requireRole = (...roles: Role[]) =>
  createMiddleware<Env>(async (c, next) => {
    const s = c.get("session");
    if (!roles.includes(s.role) || (s.role === "admin" && !s.mfa)) {
      console.warn(`authz denied: role=${s.role} path=${c.req.path}`); // authorization failures are always logged
      return c.json({ error: "forbidden" }, 403);
    }
    await next();
  });

/** A kunde reaches only their own projekt. Admin passes. */
export const requireProjectAccess = (getOwner: (projektId: string) => string | undefined) =>
  createMiddleware<Env>(async (c, next) => {
    const s = c.get("session");
    const id = c.req.param("id") ?? "";
    if (s.role === "kunde" && getOwner(id) !== s.userId) {
      console.warn(`authz denied: projekt access user=${s.userId} projekt=${id}`);
      return c.json({ error: "forbidden" }, 403);
    }
    await next();
  });

/* ---------- in-memory stand-in for Drizzle ---------- */

const projekte = new Map<string, Projekt>();
const ownerOf = (id: string) => projekte.get(id)?.ownerUserId;

/* ---------- routes ---------- */

const api = new Hono<Env>();
api.use("*", devSession);

// kunde + admin: one projekt. A kunde response goes through toKundeView(): interneNotiz is never serialized.
api.get("/projekt/:id", requireRole("kunde", "admin"), requireProjectAccess(ownerOf), (c) => {
  const p = projekte.get(c.req.param("id"));
  if (!p) return c.json({ error: "notfound" }, 404);
  return c.json(c.get("session").role === "admin" ? p : toKundeView(p));
});

// admin only
api.get("/admin/projekte", requireRole("admin"), (c) =>
  c.json([...projekte.values()].map((p) => ({ id: p.id, vertragsstatus: p.vertragsstatus }))),
);

// TODO: PUT /projekt/:id/{basisdaten,mieter,zaehler,preise,steuer,bemerkung}
//       validate with sectionSchemaFor(role, key) from @d4d/shared, then persist via Drizzle.
// TODO: PATCH /admin/projekte/:id/status (admin only, "kundenportal" triggers the invitation mail)

app.route("/api", api);

app.onError((err, c) => {
  console.error(`unhandled: ${c.req.method} ${c.req.path}`, err.name); // no payloads, no personal data
  return c.json({ error: "internal" }, 500);
});

const port = Number(process.env.PORT ?? 4000);
serve({ fetch: app.fetch, port }, (i) => console.log(`api listening on :${i.port}`));
