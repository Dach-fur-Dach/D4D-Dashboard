import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, test } from "node:test";
import { and, eq } from "drizzle-orm";
import type { Express } from "express";
import type pg from "pg";
import { createApp } from "../src/app";
import { createTokenVerifier, signLocalToken } from "../src/auth/token";
import { loadConfig, type Config } from "../src/config";
import { createDb, type Db } from "../src/db/client";
import { DEMO_PERSONAS } from "../src/db/demo-personas";
import { kunde, projekt, stromvertrag, wohnung, zaehler } from "../src/db/schema";
import { createIsolatedDatabase } from "./isolated-db";

/*
 * Every registered API route, called by every principal. Kunde A owns the ids in each request; kunde B is another
 * landlord and must get the same 404 as for an id that does not exist. The guard at the end fails when a route is
 * registered on the app but missing from ROUTES, so a new route cannot skip the matrix.
 */

const PRINCIPALS = ["anonym", "kundeA", "kundeB", "adminAal1", "adminAal2"] as const;
type PrincipalName = (typeof PRINCIPALS)[number];

/** An HTTP status, or a 403 whose error code says the admin session lacks MFA. */
type Outcome = number | "mfa_required";
type Expected = Record<PrincipalName, Outcome>;
type Call = { path: string; body?: unknown };
type RouteCase = { route: string; expected: Expected; call: () => Promise<Call> };

const everyone = (status: number): Expected => ({ anonym: status, kundeA: status, kundeB: status, adminAal1: status, adminAal2: status });
const ownKunde = (ok: number): Expected => ({ anonym: 401, kundeA: ok, kundeB: ok, adminAal1: 403, adminAal2: 403 });
const projektScoped = (ok: number): Expected => ({ anonym: 401, kundeA: ok, kundeB: 404, adminAal1: "mfa_required", adminAal2: ok });
const adminOnly = (ok: number): Expected => ({ anonym: 401, kundeA: 403, kundeB: 403, adminAal1: "mfa_required", adminAal2: ok });

let config: Config;
let db: Db;
let pool: pg.Pool;
let server: Server;
let base: string;
let dropDatabase: () => Promise<void>;
const tokens: Partial<Record<PrincipalName, string>> = {};
const ids = { kundeA: "", projektA: "", projektB: "" };

let counter = 0;
const unique = (prefix: string) => `${prefix} ${++counter}`;

async function newWohnung(projektId = ids.projektA): Promise<string> {
  const [row] = await db.insert(wohnung).values({ projektId, bezeichnung: unique("Matrix WE") }).returning({ id: wohnung.id });
  return row.id;
}

async function newZaehler(): Promise<string> {
  const [row] = await db.insert(zaehler).values({ projektId: ids.projektA, art: "allgemeinstrom" }).returning({ id: zaehler.id });
  return row.id;
}

async function newStromvertrag(enddatum: string | null = null): Promise<string> {
  const [row] = await db
    .insert(stromvertrag)
    .values({ wohnungId: await newWohnung(), vorname: "Mia", nachname: "Matrix", startdatum: "2025-01-01", enddatum })
    .returning({ id: stromvertrag.id });
  return row.id;
}

const A = (suffix = "") => `/api/projekte/${ids.projektA}${suffix}`;

const ROUTES: RouteCase[] = [
  { route: "GET /health", expected: everyone(200), call: async () => ({ path: "/health" }) },

  /* ---------- the signed-in user ---------- */
  {
    route: "POST /api/konto/verknuepfen",
    // Every login here already has a profile, so linking refuses before it looks for a Kunde.
    expected: { anonym: 401, kundeA: 409, kundeB: 409, adminAal1: 409, adminAal2: 409 },
    call: async () => ({ path: "/api/konto/verknuepfen" }),
  },
  {
    route: "GET /api/me",
    expected: { anonym: 401, kundeA: 200, kundeB: 200, adminAal1: "mfa_required", adminAal2: 200 },
    call: async () => ({ path: "/api/me" }),
  },
  { route: "GET /api/kunde", expected: ownKunde(200), call: async () => ({ path: "/api/kunde" }) },
  { route: "PATCH /api/kunde", expected: ownKunde(200), call: async () => ({ path: "/api/kunde", body: { telefon: "+49 30 0000099" } }) },
  { route: "GET /api/projekte", expected: ownKunde(200), call: async () => ({ path: "/api/projekte" }) },

  /* ---------- one building, owned by kunde A ---------- */
  { route: "GET /api/projekte/:projektId", expected: projektScoped(200), call: async () => ({ path: A() }) },
  {
    route: "PATCH /api/projekte/:projektId",
    expected: projektScoped(200),
    call: async () => ({ path: A(), body: { kundeNotiz: unique("Matrix Notiz") } }),
  },
  { route: "GET /api/projekte/:projektId/wohnungen", expected: projektScoped(200), call: async () => ({ path: A("/wohnungen") }) },
  {
    route: "POST /api/projekte/:projektId/wohnungen",
    expected: projektScoped(201),
    call: async () => ({ path: A("/wohnungen"), body: { bezeichnung: unique("Matrix neu") } }),
  },
  {
    route: "PATCH /api/projekte/:projektId/wohnungen/:wohnungId",
    expected: projektScoped(200),
    call: async () => ({ path: A(`/wohnungen/${await newWohnung()}`), body: { bezeichnung: unique("Matrix umbenannt") } }),
  },
  {
    route: "DELETE /api/projekte/:projektId/wohnungen/:wohnungId",
    expected: projektScoped(204),
    call: async () => ({ path: A(`/wohnungen/${await newWohnung()}`) }),
  },
  { route: "GET /api/projekte/:projektId/zaehler", expected: projektScoped(200), call: async () => ({ path: A("/zaehler") }) },
  {
    route: "POST /api/projekte/:projektId/zaehler",
    expected: projektScoped(201),
    call: async () => ({ path: A("/zaehler"), body: { art: "allgemeinstrom" } }),
  },
  {
    route: "PATCH /api/projekte/:projektId/zaehler/:zaehlerId",
    expected: projektScoped(200),
    call: async () => ({ path: A(`/zaehler/${await newZaehler()}`), body: { lageZaehlerschrank: "Keller" } }),
  },
  {
    route: "DELETE /api/projekte/:projektId/zaehler/:zaehlerId",
    expected: projektScoped(204),
    call: async () => ({ path: A(`/zaehler/${await newZaehler()}`) }),
  },
  { route: "GET /api/projekte/:projektId/stromvertraege", expected: projektScoped(200), call: async () => ({ path: A("/stromvertraege") }) },
  {
    route: "POST /api/projekte/:projektId/stromvertraege",
    expected: projektScoped(201),
    call: async () => ({
      path: A("/stromvertraege"),
      body: { wohnungId: await newWohnung(), vorname: "Ida", nachname: "Neumann", startdatum: "2026-12-01" },
    }),
  },
  {
    route: "PATCH /api/projekte/:projektId/stromvertraege/:vertragId",
    expected: projektScoped(200),
    call: async () => ({ path: A(`/stromvertraege/${await newStromvertrag()}`), body: { nachname: "Neumann" } }),
  },
  {
    route: "POST /api/projekte/:projektId/stromvertraege/:vertragId/anonymisieren",
    // The role check runs before the ownership check, so kunde B gets the same 403 as kunde A: nothing to probe.
    expected: adminOnly(200),
    call: async () => ({ path: A(`/stromvertraege/${await newStromvertrag("2026-01-31")}/anonymisieren`) }),
  },
  { route: "GET /api/projekte/:projektId/abrechnungen", expected: projektScoped(200), call: async () => ({ path: A("/abrechnungen") }) },

  /* ---------- D4D staff ---------- */
  { route: "GET /api/admin/kunden", expected: adminOnly(200), call: async () => ({ path: "/api/admin/kunden" }) },
  {
    route: "POST /api/admin/kunden",
    expected: adminOnly(201),
    call: async () => ({
      path: "/api/admin/kunden",
      body: { vorname: "Max", nachname: "Matrix", email: `matrix-${randomUUID().slice(0, 8)}@example.test` },
    }),
  },
  { route: "GET /api/admin/kunden/:kundeId", expected: adminOnly(200), call: async () => ({ path: `/api/admin/kunden/${ids.kundeA}` }) },
  {
    route: "PATCH /api/admin/kunden/:kundeId",
    expected: adminOnly(200),
    call: async () => ({ path: `/api/admin/kunden/${ids.kundeA}`, body: { telefon: "+49 30 0000098" } }),
  },
  {
    route: "POST /api/admin/kunden/:kundeId/projekte",
    expected: adminOnly(201),
    call: async () => ({ path: `/api/admin/kunden/${ids.kundeA}/projekte`, body: { projektname: unique("Matrix Projekt") } }),
  },
  { route: "GET /api/admin/projekte", expected: adminOnly(200), call: async () => ({ path: "/api/admin/projekte" }) },
  { route: "GET /api/admin/uebersicht", expected: adminOnly(200), call: async () => ({ path: "/api/admin/uebersicht" }) },
  {
    route: "GET /api/admin/projekte/:projektId/audit",
    expected: adminOnly(200),
    call: async () => ({ path: `/api/admin/projekte/${ids.projektA}/audit` }),
  },

  /* ---------- demo logins (mounted only when DEMO_LOGINS=true, which production refuses) ---------- */
  { route: "GET /api/demo/personas", expected: everyone(200), call: async () => ({ path: "/api/demo/personas" }) },
  { route: "POST /api/demo/login", expected: everyone(200), call: async () => ({ path: "/api/demo/login", body: { persona: "berger" } }) },
];

async function send(method: string, path: string, auth?: string, body?: unknown) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const SNAPSHOT_TABLES = ["auth.users", "profile", "kunde", "projekt", "wohnung", "zaehler", "stromvertrag", "abrechnung", "audit_log"];

/** One digest over every row the API can write, to prove that a refused request changed nothing. */
async function snapshot(): Promise<string> {
  const digests = SNAPSHOT_TABLES.map((t) => `(select coalesce(md5(string_agg(r::text, '|' order by r::text)), '') from ${t} r)`);
  const { rows } = await pool.query<{ digest: string }>(`select ${digests.join(" || ',' || ")} as digest`);
  return rows[0].digest;
}

async function assertOutcome(res: { status: number; body: { error?: string } | null }, expected: Outcome) {
  if (expected === "mfa_required") {
    assert.deepEqual([res.status, res.body?.error], [403, "mfa_required"]);
    return;
  }
  assert.equal(res.status, expected, `body: ${JSON.stringify(res.body)}`);
  if (expected === 404) assert.equal(res.body?.error, "not_found");
}

before(async () => {
  const isolated = await createIsolatedDatabase(`authz_matrix_${process.pid}`);
  dropDatabase = isolated.drop;
  config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: isolated.url,
    SUPABASE_JWT_SECRET: "test-secret-test-secret-test-secret-1234",
    DEMO_LOGINS: "true",
  });
  ({ db, pool } = createDb(config.DATABASE_URL));
  const app = createApp(config, db, createTokenVerifier(config));
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  // Real Supabase logins have a confirmed email, so account linking reaches its own checks instead of stopping there.
  await pool.query("update auth.users set email_confirmed_at = now()");

  const { admin, mueller, berger } = DEMO_PERSONAS;
  const sign = (userId: string, email: string, aal2: boolean) => signLocalToken(config, { userId, email, aal2 });
  tokens.kundeA = await sign(mueller.userId, mueller.email, false);
  tokens.kundeB = await sign(berger.userId, berger.email, false);
  tokens.adminAal1 = await sign(admin.userId, admin.email, false);
  tokens.adminAal2 = await sign(admin.userId, admin.email, true);

  const [a] = await db
    .select({ kundeId: kunde.id, projektId: projekt.id })
    .from(kunde)
    .innerJoin(projekt, eq(projekt.kundeId, kunde.id))
    .where(eq(kunde.userId, mueller.userId));
  const [b] = await db
    .select({ projektId: projekt.id })
    .from(kunde)
    .innerJoin(projekt, eq(projekt.kundeId, kunde.id))
    .where(and(eq(kunde.userId, berger.userId), eq(projekt.projektname, "Isarstraße 40")));
  Object.assign(ids, { kundeA: a.kundeId, projektA: a.projektId, projektB: b.projektId });
});

after(async () => {
  server.close();
  await pool.end();
  await dropDatabase();
});

describe("authorization matrix", () => {
  for (const c of ROUTES) {
    const [method] = c.route.split(" ");
    describe(c.route, () => {
      for (const who of PRINCIPALS) {
        test(`${who}: ${c.expected[who]}`, async () => {
          const { path, body } = await c.call();
          const before = await snapshot();
          const res = await send(method, path, tokens[who], body);
          await assertOutcome(res, c.expected[who]);
          if (res.status >= 400) assert.equal(await snapshot(), before, "a refused request changed data");
        });
      }
    });
  }
});

describe("kunde B with kunde A's child ids under B's own Projekt", () => {
  const B = (suffix: string) => `/api/projekte/${ids.projektB}${suffix}`;
  const cases: { name: string; method: string; call: () => Promise<Call> }[] = [
    { name: "PATCH a Wohnung", method: "PATCH", call: async () => ({ path: B(`/wohnungen/${await newWohnung()}`), body: { bezeichnung: "gekapert" } }) },
    { name: "DELETE a Wohnung", method: "DELETE", call: async () => ({ path: B(`/wohnungen/${await newWohnung()}`) }) },
    { name: "PATCH a Zähler", method: "PATCH", call: async () => ({ path: B(`/zaehler/${await newZaehler()}`), body: { lageZaehlerschrank: "gekapert" } }) },
    { name: "DELETE a Zähler", method: "DELETE", call: async () => ({ path: B(`/zaehler/${await newZaehler()}`) }) },
    { name: "PATCH a Stromvertrag", method: "PATCH", call: async () => ({ path: B(`/stromvertraege/${await newStromvertrag()}`), body: { nachname: "gekapert" } }) },
    {
      name: "POST a Stromvertrag for a Wohnung",
      method: "POST",
      call: async () => ({ path: B("/stromvertraege"), body: { wohnungId: await newWohnung(), vorname: "Eve", nachname: "Fremd" } }),
    },
  ];

  for (const c of cases) {
    test(`${c.name}: 404, nothing changed`, async () => {
      const { path, body } = await c.call();
      const before = await snapshot();
      await assertOutcome(await send(c.method, path, tokens.kundeB, body), 404);
      assert.equal(await snapshot(), before);
    });
  }

  // The composite foreign key answers a foreign Wohnung like a missing one (409 in_use), so it reveals nothing.
  test("POST a Zähler for a Wohnung: same answer as for a missing Wohnung, nothing changed", async () => {
    const foreign = await newWohnung();
    const before = await snapshot();
    const toForeign = await send("POST", B("/zaehler"), tokens.kundeB, { art: "unterzaehler", wohnungId: foreign });
    const toMissing = await send("POST", B("/zaehler"), tokens.kundeB, { art: "unterzaehler", wohnungId: randomUUID() });
    assert.deepEqual(toForeign, toMissing);
    assert.ok(toForeign.status >= 400, `body: ${JSON.stringify(toForeign.body)}`);
    assert.equal(await snapshot(), before);
  });

  test("kunde A's Projekt answers like a Projekt that does not exist", async () => {
    assert.deepEqual(await send("GET", A(), tokens.kundeB), await send("GET", `/api/projekte/${randomUUID()}`, tokens.kundeB));
  });

  test("an admin anonymising a contract under the wrong Projekt gets 404, nothing changed", async () => {
    const path = B(`/stromvertraege/${await newStromvertrag("2026-01-31")}/anonymisieren`);
    const before = await snapshot();
    await assertOutcome(await send("POST", path, tokens.adminAal2), 404);
    assert.equal(await snapshot(), before);
  });
});

/** Express 5 keeps its routing table on app.router; the public types do not describe the layers, hence the casts. */
type Layer = { route?: { path: string; methods: Record<string, boolean> }; handle: { stack?: Layer[] }; match(path: string): boolean };

function mountPath(layer: Layer): string {
  if (layer.match("/")) return "";
  if (layer.match("/api")) return "/api";
  throw new Error("A router is mounted at a path this guard does not know. Add it to mountPath().");
}

function registeredRoutes(app: Express): string[] {
  const found: string[] = [];
  const walk = (stack: Layer[], prefix: string) => {
    for (const layer of stack) {
      if (layer.route) {
        for (const method of Object.keys(layer.route.methods)) found.push(`${method.toUpperCase()} ${prefix}${layer.route.path}`);
      } else if (layer.handle.stack) {
        walk(layer.handle.stack, prefix + mountPath(layer));
      }
    }
  };
  walk((app as unknown as { router: { stack: Layer[] } }).router.stack, "");
  return found;
}

test("every registered route is in the matrix, and the matrix lists no route that does not exist", () => {
  const app = createApp(config, db, createTokenVerifier(config));
  assert.deepEqual(registeredRoutes(app).sort(), ROUTES.map((r) => r.route).sort());
});
